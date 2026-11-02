import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { orderEvents, orders } from '../server/db/schema'
import { stableId } from '../server/db/seed'
import { withTenant } from '../server/db/tenant'
import { addMovement, chargeOrder, closeSession, openSession } from '../server/domain/cashier'
import { getTickets } from '../server/domain/kitchen'
import {
  addItems,
  createOrder,
  getOrderView,
  MAX_UNITS_PER_ORDER,
  pickupItems,
  requestBill,
  sendOrder
} from '../server/domain/orders'
import { allowedChannel } from '../server/realtime/sse'
import { createTenant, setPortions, type TestTenant } from './helpers'

const eventsOf = (t: TestTenant, orderId: string, type: string) =>
  t.as('admin', ({ tx }) => tx.select().from(orderEvents).where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.type, type))))

async function draftOrder(t: TestTenant) {
  const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
  const added = await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('BEB-JAM'), qty: 1 }]))
  return { id: o.id, itemId: added.itemIds[0]! }
}

describe('O1: pedir la cuenta', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('cuenta')
  })
  afterAll(() => closeDb())

  it('sin nada enviado → 409 nothing_to_bill', async () => {
    const o = await draftOrder(t)
    await expect(t.as('mesera', (ctx) => requestBill(ctx, o.id))).rejects.toMatchObject({ statusCode: 409, code: 'nothing_to_bill' })
    const empty = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
    await expect(t.as('mesera', (ctx) => requestBill(ctx, empty.id))).rejects.toMatchObject({ code: 'nothing_to_bill' })
  })

  it('pedirla dos veces es idempotente: no pisa billRequestedAt ni repite el evento', async () => {
    const o = await draftOrder(t)
    await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    const first = await t.as('mesera', (ctx) => requestBill(ctx, o.id))
    await new Promise((r) => setTimeout(r, 15))
    const second = await t.as('mesera', (ctx) => requestBill(ctx, o.id))
    expect(second.billRequestedAt).toBe(first.billRequestedAt)
    expect(await eventsOf(t, o.id, 'order.bill_requested')).toHaveLength(1)
  })

  it('agregar platos después reabre la cuenta y emite order.bill_reopened', async () => {
    const o = await draftOrder(t)
    await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    await t.as('mesera', (ctx) => requestBill(ctx, o.id))
    const added = await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('BEB-HOR'), qty: 1 }]))
    expect(added.billReopened).toBe(true)
    expect(added.order.billRequestedAt).toBeNull()
    const ev = await eventsOf(t, o.id, 'order.bill_reopened')
    expect(ev).toHaveLength(1)
    expect(ev[0]!.channels).toEqual(expect.arrayContaining(['waiter', 'cashier']))
    expect(ev[0]!.payload).toMatchObject({ orderId: o.id, trigger: 'items_added' })
  })

  it('enviar un borrador que ya estaba antes de pedir la cuenta también la reabre; un reenvío sin borradores no', async () => {
    const o = await draftOrder(t)
    await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('BEB-HOR'), qty: 1 }]))
    // Con un borrador pendiente la cuenta se puede pedir (hay algo enviado); lo borrador no cuenta
    await t.as('mesera', (ctx) => requestBill(ctx, o.id))
    const sent = await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    expect(sent.billReopened).toBe(true)
    expect(sent.order.billRequestedAt).toBeNull()
    const ev = await eventsOf(t, o.id, 'order.bill_reopened')
    expect(ev).toHaveLength(1)
    expect(ev[0]!.payload).toMatchObject({ trigger: 'sent' })

    await t.as('mesera', (ctx) => requestBill(ctx, o.id))
    const noop = await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    expect(noop.billReopened).toBe(false)
    const [row] = await t.as('admin', ({ tx }) => tx.select().from(orders).where(eq(orders.id, o.id)))
    expect(row!.billRequestedAt).not.toBeNull()
  })

  it('agregar y enviar en un solo paso (cola offline) avisa que la cuenta se reabrió', async () => {
    const o = await draftOrder(t)
    await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    await t.as('mesera', (ctx) => requestBill(ctx, o.id))
    const added = await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('BEB-TAM'), qty: 1 }]))
    const sent = await t.as('mesera', (ctx) => sendOrder(ctx, o.id, { itemIds: added.itemIds }))
    expect(sent.billReopened).toBe(false) // ya se reabrió al agregar
    expect((await t.as('mesera', (ctx) => getOrderView(ctx, o.id))).billRequestedAt).toBeNull()
    expect(await eventsOf(t, o.id, 'order.bill_reopened')).toHaveLength(1)
  })
})

describe('O5, O7, O8, O10: pase, porciones, topes y notas', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('ops')
  })

  it('pickup con itemIds [] no recoge todo: es 400; sin lista sí recoge lo enviado', async () => {
    const o = await draftOrder(t)
    await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    await expect(t.as('mesera', (ctx) => pickupItems(ctx, o.id, []))).rejects.toMatchObject({ statusCode: 400, code: 'no_items' })
    expect((await t.as('mesera', (ctx) => getOrderView(ctx, o.id))).items[0]!.status).toBe('sent')
    const r = await t.as('mesera', (ctx) => pickupItems(ctx, o.id))
    expect(r.itemIds).toHaveLength(1)
  })

  it('send con itemIds de otra orden o inexistentes → 400; un id ya enviado (reintento) se tolera', async () => {
    const a = await draftOrder(t)
    const b = await draftOrder(t)
    const ghost = '019a0000-0000-7000-8000-000000000000'
    await expect(t.as('mesera', (ctx) => sendOrder(ctx, a.id, { itemIds: [a.itemId, b.itemId, ghost] }))).rejects.toMatchObject({
      statusCode: 400,
      code: 'unknown_items',
      data: { itemIds: [b.itemId, ghost] }
    })
    const first = await t.as('mesera', (ctx) => sendOrder(ctx, a.id, { itemIds: [a.itemId] }))
    expect(first.sent).toEqual([a.itemId])
    const retry = await t.as('mesera', (ctx) => sendOrder(ctx, a.id, { itemIds: [a.itemId] }))
    expect(retry.sent).toEqual([])
  })

  it('faltan porciones (quedan 3 y piden 5): motivo propio y cuántas quedan; con 0 sigue «portions_exhausted»', async () => {
    await setPortions(t, 'FUE-COC', 3)
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('FUE-COC'), qty: 5 }]))
    const r = await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    expect(r.rejected[0]).toMatchObject({ reason: 'portions_insufficient', portionsLeft: 3 })

    await setPortions(t, 'FUE-COC', 0)
    const o2 = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
    await t.as('mesera', (ctx) => addItems(ctx, o2.id, [{ productId: t.product('FUE-COC'), qty: 1 }]))
    const r2 = await t.as('mesera', (ctx) => sendOrder(ctx, o2.id))
    expect(r2.rejected[0]).toMatchObject({ reason: 'portions_exhausted', portionsLeft: 0 })
  })

  it('tope de unidades por orden: la suma acumulada pasa el límite → 409', async () => {
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
    const lines = Array.from({ length: MAX_UNITS_PER_ORDER / 50 }, () => ({ productId: t.product('BEB-JAM'), qty: 50 }))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, lines))
    await expect(t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('BEB-JAM'), qty: 1 }]))).rejects.toMatchObject({
      statusCode: 409,
      code: 'order_too_large'
    })
  })

  it('notas de solo espacios quedan en null en la orden y en los ítems', async () => {
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar', note: '   ' }))
    expect(o.note).toBeNull()
    const r = await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('BEB-JAM'), qty: 1, notes: '   ', allergyNote: '  ' }]))
    const item = r.order.items[0]!
    expect(item.notes).toBeNull()
    expect(item.allergy).toBeNull()
  })

  it('S3: otra mesera puede operar la orden (diseño) y el actor queda en order_events', async () => {
    const o = await draftOrder(t)
    const otra = stableId(`${t.slug}:user:mesera2`)
    await withTenant(t.id, (ctx) => sendOrder(ctx, o.id), { actorId: otra })
    const evs = await t.as('admin', ({ tx }) => tx.select().from(orderEvents).where(and(eq(orderEvents.orderId, o.id), inArray(orderEvents.type, ['order.sent']))))
    expect(evs).toHaveLength(1)
    expect(evs[0]!.actorId).toBe(otra)
    expect(evs[0]!.actorId).not.toBe(t.users.mesera)
  })
})

describe('O13: urgency con todo retenido', () => {
  it('un ticket con todo retenido no sube a warn/late por la edad', async () => {
    const t = await createTenant('urg')
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('BEB-JAM'), qty: 1, hold: true }]))
    await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    await t.as('admin', async ({ tx }) => {
      const { orderItems } = await import('../server/db/schema')
      await tx.update(orderItems).set({ sentAt: new Date(Date.now() - 90 * 60_000) }).where(eq(orderItems.orderId, o.id))
    })
    const { tickets } = await t.as('cocina', (ctx) => getTickets(ctx))
    expect(tickets).toHaveLength(1)
    expect(tickets[0]).toMatchObject({ allHeld: true, urgency: 'ok' })
  })
})

describe('caja: salidas, referencias y arqueo (O2, O4)', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('caja2')
    await t.as('cajero', (ctx) => openSession(ctx, 100_000))
  })

  async function sent(sku = 'BEB-JAM') {
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product(sku), qty: 1 }]))
    await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    return o.id
  }

  it('O2: una salida mayor que el efectivo esperado → 409 con mensaje claro; igual al esperado pasa', async () => {
    await expect(t.as('cajero', (ctx) => addMovement(ctx, { type: 'out', amount: 50_000_000, reason: 'pago proveedor' }))).rejects.toMatchObject({
      statusCode: 409,
      code: 'cash_out_exceeds_expected',
      data: { expectedCash: 100_000, amount: 50_000_000 }
    })
    await t.as('cajero', (ctx) => addMovement(ctx, { type: 'in', amount: 5_000, reason: 'sencillo' }))
    const s = await t.as('cajero', (ctx) => addMovement(ctx, { type: 'out', amount: 105_000, reason: 'consignación' }))
    expect(s.expectedCash).toBe(0)
    await expect(t.as('cajero', (ctx) => addMovement(ctx, { type: 'out', amount: 1, reason: 'otra salida' }))).rejects.toMatchObject({ code: 'cash_out_exceeds_expected' })
    await t.as('cajero', (ctx) => addMovement(ctx, { type: 'in', amount: 100_000, reason: 'reposición' }))
  })

  it('O4: medios electrónicos exigen referencia de al menos 4 caracteres; efectivo no', async () => {
    const id = await sent()
    for (const reference of [undefined, '', '   ', 'abc']) {
      await expect(
        t.as('cajero', (ctx) => chargeOrder(ctx, id, { split: { kind: 'full' }, tenders: [{ method: 'nequi', amount: 8000, reference }] }))
      ).rejects.toMatchObject({ statusCode: 400, code: 'reference_required' })
    }
    const ok = await t.as('cajero', (ctx) => chargeOrder(ctx, id, { split: { kind: 'full' }, tenders: [{ method: 'nequi', amount: 8000, reference: 'NQ-4821' }] }))
    expect(ok.closed).toBe(true)
    const id2 = await sent()
    const cash = await t.as('cajero', (ctx) => chargeOrder(ctx, id2, { split: { kind: 'full' }, tenders: [{ method: 'efectivo', amount: 8000, received: 10_000 }] }))
    expect(cash.closed).toBe(true)
  })

  it('O4: cerrar con diferencia exige un motivo; sin diferencia no', async () => {
    await expect(t.as('cajero', (ctx) => closeSession(ctx, { countedCash: 1 }))).rejects.toMatchObject({ statusCode: 400, code: 'difference_note_required' })
    await expect(t.as('cajero', (ctx) => closeSession(ctx, { countedCash: 1, notes: '  ' }))).rejects.toMatchObject({ code: 'difference_note_required' })
    const expected = (await t.as('cajero', (ctx) => closeSession(ctx, { countedCash: 1, notes: 'faltó sencillo' }))).expectedCash
    expect(expected).toBeGreaterThan(0)

    await t.as('cajero', (ctx) => openSession(ctx, 50_000))
    const exact = await t.as('cajero', (ctx) => closeSession(ctx, { countedCash: 50_000 }))
    expect(exact.difference).toBe(0)
  })
})

describe('S4: la cocina no ve el canal waiter', () => {
  it('allowedChannel por rol', () => {
    expect(allowedChannel('cocina', 'waiter')).toBe(false)
    expect(allowedChannel('cocina', 'cashier')).toBe(false)
    expect(allowedChannel('cocina', 'menu')).toBe(true)
    expect(allowedChannel('cocina', 'kitchen:019a0000-0000-7000-8000-000000000000')).toBe(true)
    expect(allowedChannel('mesero', 'waiter')).toBe(true)
    expect(allowedChannel('cajero', 'cashier')).toBe(true)
  })
})
