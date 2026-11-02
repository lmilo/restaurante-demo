import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { orderEvents, orderItems, quickNotes } from '../server/db/schema'
import { chargeOrder, openSession } from '../server/domain/cashier'
import { dashboardToday } from '../server/domain/dashboard'
import { getTickets, pendingPickups, pickupTicket, remindOverduePickups } from '../server/domain/kitchen'
import { getMenu } from '../server/domain/menu'
import { addItems, createOrder, fireCourse, getOrderView, pickupItems, sendOrder, updateOrder } from '../server/domain/orders'
import { listTables } from '../server/domain/tables'
import { createTenant, type TestTenant } from './helpers'

describe('cocina cero clics: enviado → recogido por la mesera', () => {
  let t: TestTenant
  let cocinaId: string
  beforeAll(async () => {
    t = await createTenant('pase')
    const menu = await t.as('mesera', (ctx) => getMenu(ctx, { publicView: false }))
    cocinaId = menu.stations!.find((s) => s.name === 'Cocina')!.id
  })
  afterAll(() => closeDb())

  async function noteId(text: string) {
    return t.as('admin', async ({ tx }) => (await tx.select().from(quickNotes).where(eq(quickNotes.text, text)))[0]!.id)
  }

  it('notas rápidas, texto libre, alergia y nota de orden llegan separadas al ticket de cocina', async () => {
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table('4'), note: 'cliente con afán' }))
    await t.as('mesera', (ctx) =>
      addItems(ctx, o.id, [
        {
          productId: t.product('TAC-PAS'),
          qty: 1,
          modifierIds: [t.modifier('tortilla', 0), t.modifier('picante', 1)],
          quickNoteIds: [],
          notes: 'una sin salsa verde',
          allergyNote: 'alérgica al maní'
        }
      ])
    )
    // Notas rápidas válidas: global, de la categoría Tacos y del producto
    const ids = await Promise.all(['Salsa aparte', 'Bien dorados', 'Piña extra'].map(noteId))
    await t.as('mesera', (ctx) =>
      addItems(ctx, o.id, [{ productId: t.product('TAC-PAS'), qty: 1, modifierIds: [t.modifier('tortilla', 1), t.modifier('picante', 0)], quickNoteIds: ids }])
    )
    // Una nota de bebidas no aplica a un taco
    await expect(
      t.as('mesera', async (ctx) =>
        addItems(ctx, o.id, [{ productId: t.product('TAC-PAS'), qty: 1, modifierIds: [t.modifier('tortilla', 0), t.modifier('picante', 0)], quickNoteIds: [await noteId('Sin hielo')] }])
      )
    ).rejects.toMatchObject({ code: 'invalid_quick_note' })

    await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    const { tickets } = await t.as('cocina', (ctx) => getTickets(ctx, cocinaId))
    const ticket = tickets.find((x) => x.orderId === o.id)!
    expect(ticket.orderNote).toBe('cliente con afán')
    expect(ticket.hasAllergy).toBe(true)
    const [withAllergy, withNotes] = ticket.items
    expect(withAllergy!.allergy).toEqual({ note: 'alérgica al maní' })
    expect(withAllergy!.notes).toBe('una sin salsa verde')
    expect(withNotes!.allergy).toBeNull()
    expect(withNotes!.quickNotes).toEqual(['Salsa aparte', 'Bien dorados', 'Piña extra'])

    await t.as('mesera', (ctx) => updateOrder(ctx, o.id, { note: 'mesa de cumpleaños' }))
    expect((await t.as('mesera', (ctx) => getOrderView(ctx, o.id))).note).toBe('mesa de cumpleaños')
  })

  it('la mesera recoge por ítem o el ticket completo; el ticket sale de cocina al recogerse todo', async () => {
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
    await t.as('mesera', (ctx) =>
      addItems(ctx, o.id, [
        { productId: t.product('POS-FLA'), qty: 1 },
        { productId: t.product('SOP-TOR'), qty: 1 },
        { productId: t.product('POS-CHU'), qty: 1 }
      ])
    )
    const sent = await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    const one = await t.as('mesera', (ctx) => pickupItems(ctx, o.id, [sent.sent[0]!]))
    expect(one.itemIds).toEqual([sent.sent[0]])
    let ticket = (await t.as('cocina', (ctx) => getTickets(ctx, cocinaId))).tickets.find((x) => x.orderId === o.id)!
    expect(ticket.items).toHaveLength(2)

    const rest = await t.as('mesera', (ctx) => pickupTicket(ctx, sent.batchId!, cocinaId))
    expect(rest.itemIds).toHaveLength(2)
    ticket = (await t.as('cocina', (ctx) => getTickets(ctx, cocinaId))).tickets.find((x) => x.orderId === o.id)!
    expect(ticket).toBeUndefined()
    const view = await t.as('mesera', (ctx) => getOrderView(ctx, o.id))
    expect(view.items.every((i) => i.status === 'picked_up' && i.pickedUpAt && i.sentAt)).toBe(true)
    expect(view.kitchenState).toBe('recogido')
    await expect(t.as('mesera', (ctx) => pickupTicket(ctx, sent.batchId!))).rejects.toMatchObject({ code: 'nothing_to_pickup' })
    await expect(t.as('mesera', (ctx) => pickupItems(ctx, o.id, [sent.sent[0]!]))).rejects.toMatchObject({ code: 'invalid_transition' })

    const events = await t.as('admin', ({ tx }) =>
      tx.select().from(orderEvents).where(and(eq(orderEvents.orderId, o.id), eq(orderEvents.type, 'item.picked_up')))
    )
    expect(events).toHaveLength(2)
    expect(events.every((e) => e.channels.includes(`kitchen:${cocinaId}`) && e.channels.includes('waiter'))).toBe(true)
  })

  it('un curso retenido no se puede recoger hasta dispararlo', async () => {
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('FUE-COC'), qty: 1, course: 2 }]))
    const sent = await t.as('mesera', (ctx) => sendOrder(ctx, o.id, { holdCourses: [2] }))
    await expect(t.as('mesera', (ctx) => pickupItems(ctx, o.id, sent.sent))).rejects.toMatchObject({ code: 'item_held' })
    await t.as('mesera', (ctx) => fireCourse(ctx, o.id, 2))
    expect((await t.as('mesera', (ctx) => pickupItems(ctx, o.id, sent.sent))).itemIds).toEqual(sent.sent)
  })

  it('recordatorio: lo enviado que pasa lateMin sin recoger aparece en la consulta y avisa una sola vez', async () => {
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table('7') }))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('SOP-TOR'), qty: 1 }]))
    const sent = await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    // Simula que se envió hace 25 minutos (lateMin = 18)
    await t.as('admin', ({ tx }) =>
      tx.update(orderItems).set({ sentAt: sql`now() - interval '25 minutes'` }).where(eq(orderItems.id, sent.sent[0]!))
    )
    const pending = await t.as('mesera', (ctx) => pendingPickups(ctx))
    const entry = pending.orders.find((x) => x.orderId === o.id)!
    expect(entry.tableLabel).toBe('7')
    expect(entry.minutesWaiting).toBeGreaterThanOrEqual(25)
    expect((await t.as('mesera', (ctx) => listTables(ctx))).tables.find((x) => x.label === '7')!.order!.counts.overdue).toBe(1)

    const first = await t.as('mesera', (ctx) => remindOverduePickups(ctx))
    expect(first.map((g) => g.orderId)).toContain(o.id)
    const second = await t.as('mesera', (ctx) => remindOverduePickups(ctx))
    expect(second.map((g) => g.orderId)).not.toContain(o.id)
    const ev = await t.as('admin', ({ tx }) => tx.select().from(orderEvents).where(and(eq(orderEvents.orderId, o.id), eq(orderEvents.type, 'pickup.overdue'))))
    expect(ev).toHaveLength(1)
    expect(ev[0]!.channels).toEqual(['waiter'])
  })

  it('dashboard: tiempo de cocina = enviado → recogido (sentToPickupMinutes)', async () => {
    await t.as('cajero', (ctx) => openSession(ctx, 0))
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('BEB-TAM'), qty: 1 }]))
    const sent = await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    await t.as('admin', ({ tx }) => tx.update(orderItems).set({ sentAt: sql`now() - interval '12 minutes'` }).where(eq(orderItems.id, sent.sent[0]!)))
    await t.as('mesera', (ctx) => pickupItems(ctx, o.id))
    await t.as('cajero', (ctx) => chargeOrder(ctx, o.id, { split: { kind: 'full' }, tenders: [{ method: 'datafono', amount: 8000, reference: 'REF-0001' }] }))
    const d = await t.as('admin', (ctx) => dashboardToday(ctx))
    const tamarindo = d.kitchen.sentToPickupMinutes.byProduct.find((p) => p.name === 'Agua de tamarindo')!
    expect(tamarindo.averageMinutes).toBeCloseTo(12, 0)
    expect(d.kitchen.sentToPickupMinutes.average).not.toBeNull()
  })
})
