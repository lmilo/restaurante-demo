import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { payments, products, tenants } from '../server/db/schema'
import { chargeOrder, closeSession, currentSession, openSession } from '../server/domain/cashier'
import { addItems, createOrder, getOrderView, pickupItems, sendOrder, voidItem, voidOrder } from '../server/domain/orders'
import { isoOffset, isValidTimeZone } from '../server/domain/time'
import { createTenant, setPortions, type TestTenant } from './helpers'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Orden para llevar con limonada (8.000) y 2 quesadillas (28.000, con porciones) ya enviada: 36.000 */
async function sentOrder(t: TestTenant) {
  const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
  const { itemIds } = await t.as('mesera', (ctx) =>
    addItems(ctx, o.id, [
      { productId: t.product('JUG-LIM'), qty: 1 },
      { productId: t.product('PIC-EMP'), qty: 2 }
    ])
  )
  await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
  return { orderId: o.id, limonada: itemIds[0]!, empanadas: itemIds[1]! }
}

const portionsOf = (t: TestTenant, sku: string) =>
  t.as('admin', async ({ tx }) => (await tx.select().from(products).where(eq(products.id, t.product(sku))))[0]!.portionsLeft)

describe('anulaciones: saldo, porciones y aprobación', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('void')
    await t.as('cajero', (ctx) => openSession(ctx, 100_000))
  })

  it('no deja anular por debajo de lo ya abonado (la orden quedaría sin poder cerrarse)', async () => {
    const { orderId, empanadas } = await sentOrder(t)
    // Total 36.000; abono de 30.000: anular 28.000 dejaría saldo negativo
    await t.as('cajero', (ctx) => chargeOrder(ctx, orderId, { split: { kind: 'full' }, tenders: [{ method: 'nequi', amount: 30_000, reference: 'REF-0001' }] }))
    await expect(t.as('mesera', (ctx) => voidItem(ctx, orderId, empanadas, 'cliente cambió', { role: 'mesero' }))).rejects.toMatchObject({
      code: 'void_below_paid',
      data: { paid: 30_000, totalAfter: 8_000 }
    })
  })

  it('anular la orden completa devuelve las porciones de lo enviado (igual que anular un ítem)', async () => {
    await setPortions(t, 'PIC-EMP', 10)
    const { orderId } = await sentOrder(t)
    expect(await portionsOf(t, 'PIC-EMP')).toBe(8)
    const r = await t.as('cajero', (ctx) => voidOrder(ctx, orderId, 'mesa se fue'))
    expect(r.status).toBe('void')
    expect(await portionsOf(t, 'PIC-EMP')).toBe(10)
  })

  it('lo servido solo lo anula caja/admin, o la mesera con aprobación; y no devuelve porciones', async () => {
    await setPortions(t, 'PIC-EMP', 10)
    const { orderId, limonada, empanadas } = await sentOrder(t)
    await t.as('mesera', (ctx) => pickupItems(ctx, orderId))
    await expect(t.as('mesera', (ctx) => voidItem(ctx, orderId, empanadas, 'mal preparado', { role: 'mesero' }))).rejects.toMatchObject({
      statusCode: 403,
      code: 'void_requires_approval'
    })
    const approved = await t.as('mesera', (ctx) => voidItem(ctx, orderId, empanadas, 'mal preparado', { role: 'mesero', approvedBy: t.users.cajero }))
    expect(approved.items.find((i) => i.id === empanadas)!.status).toBe('void')
    expect(await portionsOf(t, 'PIC-EMP')).toBe(8)
    const byCashier = await t.as('cajero', (ctx) => voidItem(ctx, orderId, limonada, 'error de digitación', { role: 'cajero' }))
    expect(byCashier.items.find((i) => i.id === limonada)!.status).toBe('void')
  })

  it('lo enviado y no servido lo anula la mesera sin aprobación y devuelve la porción', async () => {
    await setPortions(t, 'PIC-EMP', 10)
    const { orderId, empanadas } = await sentOrder(t)
    await t.as('mesera', (ctx) => voidItem(ctx, orderId, empanadas, 'cliente cambió', { role: 'mesero' }))
    expect(await portionsOf(t, 'PIC-EMP')).toBe(10)
  })
})

describe('turno de caja bajo concurrencia', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('turno')
  })
  afterAll(() => closeDb())

  it('un cobro que espera mientras se cierra el turno falla con no_open_session y no queda pago huérfano', async () => {
    await t.as('cajero', (ctx) => openSession(ctx, 100_000))
    const { orderId } = await sentOrder(t)
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const closing = t.as('cajero', async (ctx) => {
      const summary = await closeSession(ctx, { countedCash: 100_000 })
      await gate
      return summary
    })
    await sleep(150)
    const charging = t.as('cajero', (ctx) => chargeOrder(ctx, orderId, { split: { kind: 'full' }, tenders: [{ method: 'efectivo', amount: 37_000 }] }))
    await sleep(150)
    release()
    await expect(closing).resolves.toMatchObject({ expectedCash: 100_000 })
    await expect(charging).rejects.toMatchObject({ code: 'no_open_session' })
    const pays = await t.as('admin', ({ tx }) => tx.select().from(payments).where(eq(payments.orderId, orderId)))
    expect(pays).toHaveLength(0)
  })

  it('dos cierres concurrentes: uno arquea y el otro recibe no_open_session (no pisa el arqueo)', async () => {
    await t.as('cajero', (ctx) => openSession(ctx, 50_000))
    const results = await Promise.allSettled([
      t.as('cajero', (ctx) => closeSession(ctx, { countedCash: 50_000 })),
      t.as('admin', (ctx) => closeSession(ctx, { countedCash: 1, notes: 'Arqueo con faltante' }))
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const rejected = results.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(rejected.reason).toMatchObject({ code: 'no_open_session' })
    expect(await t.as('cajero', (ctx) => currentSession(ctx))).toBeNull()
  })

  it('con la resolución vencida el cobro que cierra la orden se rechaza ANTES de registrar el pago', async () => {
    await t.as('cajero', (ctx) => openSession(ctx, 0))
    const { orderId } = await sentOrder(t)
    await t.as('admin', ({ tx }) =>
      tx.update(tenants).set({ fiscalConfig: sql`jsonb_set(${tenants.fiscalConfig}, '{validTo}', '"2020-12-31"')` }).where(eq(tenants.id, t.id))
    )
    await expect(
      t.as('cajero', (ctx) => chargeOrder(ctx, orderId, { split: { kind: 'full' }, tenders: [{ method: 'datafono', amount: 36_000, reference: 'REF-0001' }] }))
    ).rejects.toMatchObject({ code: 'fiscal_resolution_expired' })
    // Un abono que no cierra sí pasa: no hay documento que emitir todavía
    await t.as('cajero', (ctx) => chargeOrder(ctx, orderId, { split: { kind: 'full' }, tenders: [{ method: 'datafono', amount: 10_000, reference: 'REF-0001' }] }))
    expect((await t.as('cajero', (ctx) => getOrderView(ctx, orderId))).totals.paid).toBe(10_000)
  })
})

describe('zona horaria (puro)', () => {
  it('desfase ISO de la zona para el CUDE y validación IANA', () => {
    expect(isoOffset(new Date('2026-06-01T12:00:00Z'), 'America/Bogota')).toBe('-05:00')
    expect(isoOffset(new Date('2026-06-01T12:00:00Z'), 'Asia/Kolkata')).toBe('+05:30')
    expect(isValidTimeZone('America/Bogota')).toBe(true)
    expect(isValidTimeZone('Bogota')).toBe(false)
  })
})
