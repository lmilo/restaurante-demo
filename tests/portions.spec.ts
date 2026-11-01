import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { orderEvents, orderItems, products } from '../server/db/schema'
import { addItems, createOrder, sendOrder, voidItem } from '../server/domain/orders'
import { availability, markSoldOut, restock } from '../server/domain/menu'
import { createTenant, setPortions, type TestTenant } from './helpers'

const COCHINITA = 'FUE-COC'

async function draftOrder(t: TestTenant, sku: string, qty = 1) {
  const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
  await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product(sku), qty }]))
  return o.id
}

describe('porciones contadas: descuento al enviar, sin sobreventa', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('porciones')
  })
  afterAll(() => closeDb())

  it('8 meseras envían a la vez con 3 porciones: exactamente 3 salen y 5 quedan rejected_sold_out', async () => {
    await setPortions(t, COCHINITA, 3)
    const orderIds = await Promise.all(Array.from({ length: 8 }, () => draftOrder(t, COCHINITA)))
    const results = await Promise.all(orderIds.map((id) => t.as('mesera', (ctx) => sendOrder(ctx, id))))

    expect(results.reduce((a, r) => a + r.sent.length, 0)).toBe(3)
    expect(results.reduce((a, r) => a + r.rejected.length, 0)).toBe(5)
    const p = await t.as('admin', async ({ tx }) => (await tx.select().from(products).where(eq(products.id, t.product(COCHINITA))))[0]!)
    expect(p.portionsLeft).toBe(0)
    expect(availability(p).available).toBe(false)
    expect(availability(p).unavailableReason).toBe('portions_exhausted')

    const statuses = await t.as('admin', ({ tx }) => tx.select({ s: orderItems.status }).from(orderItems).where(eq(orderItems.productId, t.product(COCHINITA))))
    expect(statuses.filter((s) => s.s === 'sent')).toHaveLength(3)
    expect(statuses.filter((s) => s.s === 'rejected_sold_out')).toHaveLength(5)

    // La mesera recibe el aviso de cada rechazo
    const rejectedEvents = await t.as('admin', ({ tx }) => tx.select().from(orderEvents).where(eq(orderEvents.type, 'item.rejected_sold_out')))
    expect(rejectedEvents).toHaveLength(5)
    expect(rejectedEvents.every((e) => e.channels.includes('waiter'))).toBe(true)
  })

  it('no vende 2 cuando queda 1, y anular un ítem enviado devuelve la porción', async () => {
    await setPortions(t, COCHINITA, 1)
    const big = await draftOrder(t, COCHINITA, 2)
    const r1 = await t.as('mesera', (ctx) => sendOrder(ctx, big))
    expect(r1.rejected).toHaveLength(1)

    const one = await draftOrder(t, COCHINITA, 1)
    const r2 = await t.as('mesera', (ctx) => sendOrder(ctx, one))
    expect(r2.sent).toHaveLength(1)
    await t.as('mesera', (ctx) => voidItem(ctx, one, r2.sent[0]!, 'cliente cambió de opinión'))
    const p = await t.as('admin', async ({ tx }) => (await tx.select().from(products).where(eq(products.id, t.product(COCHINITA))))[0]!)
    expect(p.portionsLeft).toBe(1)
  })

  it('agotado manual rechaza al enviar y reponer lo habilita; vence a medianoche local', async () => {
    const r = await t.as('mesera', (ctx) => markSoldOut(ctx, t.product('TAC-PAS')))
    expect(r.available).toBe(false)
    // Medianoche de Bogotá = 05:00 UTC
    expect(new Date(r.soldOutUntil!).getUTCHours()).toBe(5)
    const id = await draftOrder(t, 'BEB-JAM')
    await t.as('mesera', (ctx) =>
      addItems(ctx, id, [{ productId: t.product('TAC-PAS'), qty: 1, modifierIds: [t.modifier('tortilla', 0), t.modifier('picante', 0)] }])
    )
    const sent = await t.as('mesera', (ctx) => sendOrder(ctx, id))
    expect(sent.sent).toHaveLength(1)
    expect(sent.rejected.map((x) => x.reason)).toEqual(['sold_out'])
    const back = await t.as('mesera', (ctx) => restock(ctx, t.product('TAC-PAS')))
    expect(back.available).toBe(true)
  })

  it('el envío emite un evento por estación involucrada', async () => {
    const id = await draftOrder(t, 'BEB-JAM')
    await t.as('mesera', (ctx) => addItems(ctx, id, [{ productId: t.product('POS-FLA'), qty: 1 }]))
    const r = await t.as('mesera', (ctx) => sendOrder(ctx, id))
    const ev = await t.as('admin', async ({ tx }) =>
      (await tx.select().from(orderEvents).where(and(eq(orderEvents.orderId, id), eq(orderEvents.type, 'order.sent'))))[0]!
    )
    expect(r.sent).toHaveLength(2)
    expect(ev.channels.filter((c) => c.startsWith('kitchen:'))).toHaveLength(2)
  })
})
