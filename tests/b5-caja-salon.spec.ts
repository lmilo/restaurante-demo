import { readFileSync } from 'node:fs'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { orderEvents } from '../server/db/schema'
import { updateTable } from '../server/domain/admin'
import { chargeOrder, checkReference, getBill, openSession } from '../server/domain/cashier'
import { addItems, compItem, createOrder, getOrderView, requestBill, sendOrder, validateModifiers, voidItem } from '../server/domain/orders'
import { mergeTables } from '../server/domain/tables'
import { createTenant, type TestTenant } from './helpers'

const eventsOf = (t: TestTenant, orderId: string, type: string) =>
  t.as('admin', ({ tx }) => tx.select().from(orderEvents).where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.type, type))))

async function tableOrder(t: TestTenant, label: string, skus: string[]) {
  const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table(label) }))
  await t.as('mesera', (ctx) => addItems(ctx, o.id, skus.map((s) => ({ productId: t.product(s), qty: 1 }))))
  await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
  return o.id
}

describe('B5: caja y salón', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('b5')
    await t.as('cajero', (ctx) => openSession(ctx, 100000))
  })
  afterAll(() => closeDb())

  it('H-3: unir mesas con la cuenta pedida la reabre y avisa a mesera y caja', async () => {
    const main = await tableOrder(t, '3', ['PIC-NAC'])
    await tableOrder(t, '4', ['JUG-LIM'])
    await t.as('mesera', (ctx) => requestBill(ctx, main))
    await t.as('mesera', (ctx) => mergeTables(ctx, t.table('3'), [t.table('4')]))
    const view = await t.as('cajero', (ctx) => getOrderView(ctx, main))
    expect(view.billRequestedAt).toBeNull()
    const ev = await eventsOf(t, main, 'order.bill_reopened')
    expect(ev).toHaveLength(1)
    expect(ev[0]!.channels).toEqual(expect.arrayContaining(['waiter', 'cashier']))
    expect(ev[0]!.payload).toMatchObject({ trigger: 'merged' })
  })

  it('H-3: unir sin mover ítems (la principal estaba libre) no reabre nada', async () => {
    const src = await tableOrder(t, '5', ['PIC-NAC'])
    await t.as('mesera', (ctx) => requestBill(ctx, src))
    await t.as('mesera', (ctx) => mergeTables(ctx, t.table('6'), [t.table('5')]))
    expect(await eventsOf(t, src, 'order.bill_reopened')).toHaveLength(0)
    expect((await t.as('cajero', (ctx) => getOrderView(ctx, src))).billRequestedAt).not.toBeNull()
  })

  it('QA2-CAJA-01: cortesía tras un abono con propina deja cobrar el saldo sin propina y la cuenta avisa', async () => {
    const o = await tableOrder(t, '13', ['PIC-NAC', 'PIC-EMP'])
    const bill = await t.as('cajero', (ctx) => getBill(ctx, o))
    const cap = bill.tips.enabled ? bill.tips.maxTotal! : 0
    await t.as('cajero', (ctx) => chargeOrder(ctx, o, { split: { kind: 'full' }, tenders: [{ method: 'efectivo', amount: 10000, tip: cap, received: 10000 + cap }] }))
    const empanada = bill.order.items.find((i) => i.name !== 'Nachos')!
    await t.as('cajero', (ctx) => compItem(ctx, o, empanada.id, { reason: 'otro', note: 'cortesía de prueba' }))
    const after = await t.as('cajero', (ctx) => getBill(ctx, o))
    expect(after.tips).toMatchObject({ enabled: true, capExceeded: true })
    const balance = after.order.totals.balance
    expect(balance).toBeGreaterThan(0)
    const r = await t.as('cajero', (ctx) => chargeOrder(ctx, o, { split: { kind: 'full' }, tenders: [{ method: 'efectivo', amount: balance, tip: 0 }] }))
    expect(r.closed).toBe(true)
  })

  it('QA2-CAJA-01: con propina nueva sobre el tope sigue rechazando, con max en 0 como mínimo', async () => {
    const o = await tableOrder(t, '14', ['PIC-NAC'])
    await expect(
      t.as('cajero', (ctx) => chargeOrder(ctx, o, { split: { kind: 'full' }, tenders: [{ method: 'efectivo', amount: 22000, tip: 99999 }] }))
    ).rejects.toMatchObject({ code: 'tip_over_cap' })
  })

  it('QA3-ADM-H05: desactivar una mesa con cuenta abierta es 409 con el mensaje exacto; libre sí se puede', async () => {
    await tableOrder(t, '7', ['PIC-NAC'])
    await expect(t.as('admin', (ctx) => updateTable(ctx, t.table('7'), { active: false }))).rejects.toMatchObject({
      statusCode: 409,
      code: 'table_has_open_order',
      message: 'La mesa 7 tiene una cuenta abierta. Ciérrala o muévela antes de desactivarla.'
    })
    const row = await t.as('admin', (ctx) => updateTable(ctx, t.table('8'), { active: false }))
    expect(row.active).toBe(false)
  })

  it('QA2-CAJA-02: la referencia repetida en el turno avisa sin bloquear el cobro', async () => {
    const a = await tableOrder(t, '9', ['PIC-NAC'])
    const b = await tableOrder(t, '10', ['PIC-NAC'])
    const first = await t.as('cajero', (ctx) => chargeOrder(ctx, a, { split: { kind: 'full' }, tenders: [{ method: 'nequi', amount: 22000, reference: 'DUP-0001' }] }))
    expect(first.warnings).toEqual([])
    expect(await t.as('cajero', (ctx) => checkReference(ctx, 'nequi', 'dup-0001', b))).toMatchObject({ used: true, channel: 'mesa', label: '9' })
    expect(await t.as('cajero', (ctx) => checkReference(ctx, 'datafono', 'DUP-0001', b))).toEqual({ used: false })
    const second = await t.as('cajero', (ctx) => chargeOrder(ctx, b, { split: { kind: 'full' }, tenders: [{ method: 'nequi', amount: 22000, reference: 'DUP-0001' }] }))
    expect(second.closed).toBe(true)
    expect(second.warnings).toEqual([expect.objectContaining({ code: 'reference_reused', method: 'nequi', label: '9' })])
  })

  it('QA2-CAJA-03: efectivo recibido más de 10 veces lo debido se acepta con bandera', async () => {
    const o = await tableOrder(t, '11', ['PIC-NAC'])
    const r = await t.as('cajero', (ctx) => chargeOrder(ctx, o, { split: { kind: 'full' }, tenders: [{ method: 'efectivo', amount: 22000, received: 1_000_000 }] }))
    expect(r.closed).toBe(true)
    expect(r.warnings).toEqual([expect.objectContaining({ code: 'cash_received_high', received: 1_000_000 })])
  })

  it('SA-8: quien toca una orden ajena queda en el rastro y la orden dice quién la tomó', async () => {
    const o = await tableOrder(t, '12', ['PIC-NAC', 'PIC-EMP'])
    const view = await t.as('admin', (ctx) => getOrderView(ctx, o))
    expect(view.openedByName).toBeTruthy()
    const item = view.items[0]!
    await t.as('admin', (ctx) => addItems(ctx, o, [{ productId: t.product('JUG-LIM'), qty: 1 }]))
    await t.as('admin', (ctx) => voidItem(ctx, o, item.id, 'error de toma'))
    const added = (await eventsOf(t, o, 'order.items_added')).filter((e) => e.actorId === t.users.admin)
    expect(added[0]!.payload).toMatchObject({ byOther: true, openedBy: t.users.mesera })
    const voided = await eventsOf(t, o, 'item.voided')
    expect(voided[0]).toMatchObject({ actorId: t.users.admin })
    expect(voided[0]!.payload).toMatchObject({ byOther: true })
    // La propia mesera no deja la marca
    const own = (await eventsOf(t, o, 'order.items_added')).find((e) => e.actorId === t.users.mesera)
    expect(own!.payload).not.toHaveProperty('byOther')
  })

  it('H-2: el mensaje del modificador obligatorio dice qué hacer', () => {
    const g = (min: number, max: number) => [{ id: 'g', name: 'Escarchado', minSelect: min, maxSelect: max, modifiers: [{ id: 'a' }, { id: 'b' }] }]
    expect(() => validateModifiers('Margarita', g(1, 1), [])).toThrow('Margarita: elige 1 de "Escarchado"')
    expect(() => validateModifiers('Margarita', g(2, 2), ['a'])).toThrow('elige 2 de')
    expect(() => validateModifiers('Margarita', g(1, 2), [])).toThrow('elige al menos 1 de')
    expect(() => validateModifiers('Margarita', g(0, 1), ['a', 'b'])).toThrow('elige máximo 1 de')
  })

  it('H-7: reusar el id de una orden con otra mesa o canal es 409; el reintento idéntico sigue devolviendo la orden', async () => {
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table('1') }))
    expect((await t.as('mesera', (ctx) => createOrder(ctx, { id: o.id, channel: 'mesa', tableId: t.table('1') }))).id).toBe(o.id)
    await expect(t.as('mesera', (ctx) => createOrder(ctx, { id: o.id, channel: 'mesa', tableId: t.table('2') }))).rejects.toMatchObject({ code: 'order_id_mismatch' })
    await expect(t.as('mesera', (ctx) => createOrder(ctx, { id: o.id, channel: 'llevar' }))).rejects.toMatchObject({ code: 'order_id_mismatch' })
  })

  it('H-8: «José» compuesto y con tilde combinada es el mismo nombre de cuenta', async () => {
    await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'barra', tabName: 'José' }))
    await expect(t.as('mesera', (ctx) => createOrder(ctx, { channel: 'barra', tabName: 'José' }))).rejects.toMatchObject({ code: 'tab_name_taken' })
  })

  it('H-9: el 429 del pedido QR manda Retry-After con los segundos que calcula el dominio', () => {
    const handler = readFileSync('server/api/public/orders/[qrToken].post.ts', 'utf8')
    expect(handler).toMatch(/statusCode === 429\) setHeader\(event, 'Retry-After', Number\(err\.data\?\.retryAfterSeconds/)
    expect(readFileSync('server/domain/qrOrders.ts', 'utf8')).toMatch(/retryAfterSeconds: Math\.ceil\(limit\.retryAfterMs \/ 1000\)/)
  })

  it('H-8: el esquema de POST /api/orders normaliza el nombre de la cuenta a NFC', () => {
    expect(readFileSync('server/api/orders/index.post.ts', 'utf8')).toMatch(/normalize\('NFC'\)/)
  })
})
