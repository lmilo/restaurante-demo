import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { orderEvents } from '../server/db/schema'
import { chargeOrder, openSession } from '../server/domain/cashier'
import { dashboardHourly } from '../server/domain/dashboard'
import { getTickets } from '../server/domain/kitchen'
import { addItems, createOrder, pickupItems, sendOrder, unpickupItems } from '../server/domain/orders'
import { listTables } from '../server/domain/tables'
import { createTenant, type TestTenant } from './helpers'

describe('pase: recogido parcial, deshacer y lo que ven cocina y mesera', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('fase4')
  })
  afterAll(() => closeDb())

  async function orderWithTwoPlates(table: string) {
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table(table) }))
    await t.as('mesera', (ctx) =>
      addItems(ctx, o.id, [
        { productId: t.product('TAC-SUA'), qty: 2, modifierIds: [t.modifier('tortilla', 0), t.modifier('picante', 1)], quickNoteIds: [] },
        { productId: t.product('ANT-GUA'), qty: 1, modifierIds: [t.modifier('picante', 0)], quickNoteIds: [] }
      ])
    )
    const sent = await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    return { orderId: o.id, batchId: sent.batchId!, itemIds: sent.sent }
  }

  it('el ticket trae la mesera y lo ya recogido del mismo envío', async () => {
    const { orderId, batchId, itemIds } = await orderWithTwoPlates('2')
    await t.as('mesera', (ctx) => pickupItems(ctx, orderId, [itemIds[0]!]))
    const { tickets } = await t.as('cocina', (ctx) => getTickets(ctx))
    const ticket = tickets.find((x) => x.batchId === batchId)!
    expect(ticket.waiterName).toBeTruthy()
    expect(ticket.items).toHaveLength(1)
    expect(ticket.pickedItems).toEqual([{ name: expect.any(String), qty: 2 }])
  })

  it('la mesa en cocina dice desde cuándo espera lo más viejo sin recoger', async () => {
    const { orderId } = await orderWithTwoPlates('3')
    const { tables } = await t.as('mesera', (ctx) => listTables(ctx))
    const mesa = tables.find((x) => x.order?.id === orderId)!
    expect(mesa.state).toBe('en_cocina')
    expect(Date.parse(mesa.order!.kitchenSince!)).toBeLessThanOrEqual(Date.now())
    await t.as('mesera', (ctx) => pickupItems(ctx, orderId))
    const after = (await t.as('mesera', (ctx) => listTables(ctx))).tables.find((x) => x.order?.id === orderId)!
    expect(after.order!.kitchenSince).toBeNull()
  })

  it('deshacer un recogido devuelve el plato a su ticket y avisa a cocina y caja', async () => {
    const { orderId, batchId, itemIds } = await orderWithTwoPlates('5')
    await t.as('mesera', (ctx) => pickupItems(ctx, orderId))
    expect((await t.as('cocina', (ctx) => getTickets(ctx))).tickets.find((x) => x.batchId === batchId)).toBeUndefined()

    const r = await t.as('mesera', (ctx) => unpickupItems(ctx, orderId, [itemIds[1]!]))
    expect(r.itemIds).toEqual([itemIds[1]])
    const back = (await t.as('cocina', (ctx) => getTickets(ctx))).tickets.find((x) => x.batchId === batchId)!
    expect(back.items.map((i) => i.id)).toEqual([itemIds[1]])
    expect(back.pickedItems).toHaveLength(1)

    const [ev] = await t.as('admin', ({ tx }) =>
      tx.select().from(orderEvents).where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.type, 'item.unpicked')))
    )
    expect(ev!.channels).toEqual(expect.arrayContaining(['waiter', 'cashier', 'dashboard', `kitchen:${back.stationId}`]))
  })

  it('no deshace lo que no está recogido ni ítems de otra orden', async () => {
    const a = await orderWithTwoPlates('6')
    await expect(t.as('mesera', (ctx) => unpickupItems(ctx, a.orderId, [a.itemIds[0]!]))).rejects.toMatchObject({ code: 'invalid_transition' })
    const b = await orderWithTwoPlates('7')
    await t.as('mesera', (ctx) => pickupItems(ctx, b.orderId))
    await expect(t.as('mesera', (ctx) => unpickupItems(ctx, a.orderId, [b.itemIds[0]!]))).rejects.toMatchObject({ code: 'not_found' })
  })

  it('el promedio por hora reparte lo vendido entre los días del rango', async () => {
    const { orderId } = await orderWithTwoPlates('8')
    await t.as('mesera', (ctx) => pickupItems(ctx, orderId))
    await t.as('cajero', (ctx) => openSession(ctx, 0))
    const tomorrow = new Date(Date.now() + 24 * 3600_000)
    const before = await t.as('admin', (ctx) => dashboardHourly(ctx, 7, tomorrow))
    const order = await t.as('cajero', (ctx) => chargeOrder(ctx, orderId, { split: { kind: 'full' }, tenders: [{ method: 'efectivo', amount: 2 * 22000 + 19000 }] }))
    expect(order).toBeTruthy()
    const after = await t.as('admin', (ctx) => dashboardHourly(ctx, 7, tomorrow))
    expect(after.byHour).toHaveLength(24)
    const gained = after.byHour.reduce((n, h) => n + h.sales, 0) - before.byHour.reduce((n, h) => n + h.sales, 0)
    expect(gained).toBeGreaterThan(0)
    // Hoy no entra en el promedio de hoy (solo días anteriores)
    const today = await t.as('admin', (ctx) => dashboardHourly(ctx, 7))
    expect(today.byHour.every((h) => h.sales === 0)).toBe(true)
  })
})
