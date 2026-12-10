import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { fiscalDocuments, orders } from '../server/db/schema'
import { chargeOrder, closeZeroBalance, getBill, listOpenOrders, openSession } from '../server/domain/cashier'
import { dashboardToday } from '../server/domain/dashboard'
import { getTickets } from '../server/domain/kitchen'
import { addItems, compItem, createOrder, fireCourse, getOrderView, requestBill, sendOrder, uncompItem } from '../server/domain/orders'
import { listTables } from '../server/domain/tables'
import { uuidv7 } from '../server/db/tenant'
import { createTenant, type TestTenant } from './helpers'

const INC = (gross: number) => Math.round((gross * 800) / 10800)

/**
 * Mesa con 2 margaritas (46.000), una Laguna azul de cortesía (21.000 de carta) y
 * 2 Budweiser en michelada (2 × 10.000). Lo cobrable: 66.000.
 */
async function promoOrder(t: TestTenant, table: string) {
  const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table(table) }))
  const { itemIds } = await t.as('mesera', (ctx) =>
    addItems(ctx, o.id, [
      { productId: t.product('COC-MAR'), qty: 2, seat: 1, modifierIds: [t.modifier('escarchado', 0)] },
      { productId: t.product('COC-LAG'), qty: 1, seat: 2, comp: { reason: 'promo' } },
      { productId: t.product('CER-BUD'), qty: 2, seat: 2, modifierIds: [t.modifier('cerveza', 2)] }
    ])
  )
  await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
  return { orderId: o.id, margaritas: itemIds[0]!, laguna: itemIds[1]!, cervezas: itemIds[2]! }
}

describe('cortesías: se preparan, se cobran $0 y quedan registradas', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('comp')
    await t.as('cajero', (ctx) => openSession(ctx, 100_000))
  })
  afterAll(() => closeDb())

  it('al agregar: la línea va a la barra, no suma al total ni al INC y guarda quién y el valor de carta', async () => {
    const { orderId, laguna } = await promoOrder(t, '1')
    const view = await t.as('cajero', (ctx) => getOrderView(ctx, orderId))
    const comp = view.items.find((i) => i.id === laguna)!
    expect(comp).toMatchObject({ status: 'sent', unitPrice: 21000, lineTotal: 0, taxAmount: 0 })
    expect(comp.comp).toMatchObject({ reason: 'promo', value: 21000, byId: t.users.mesera, byName: 'Camila' })
    // El INC se calcula por línea (como el documento POS): la cortesía aporta 0
    const tax = INC(46000) + INC(20000)
    expect(view.totals).toMatchObject({ total: 66000, tax, comps: { count: 1, value: 21000 } })

    const bill = await t.as('cajero', (ctx) => getBill(ctx, orderId))
    expect(bill.taxes).toEqual([{ taxCode: 'INC8', rateBps: 800, base: 66000 - tax, amount: tax }])

    const { tickets } = await t.as('cocina', (ctx) => getTickets(ctx))
    expect(tickets.find((x) => x.orderId === orderId)!.items.map((i) => i.name)).toContain('Laguna azul')
  })

  it('después de enviar: la mesera la marca y la caja la quita; vuelve al precio de carta con modificadores', async () => {
    const { orderId, cervezas } = await promoOrder(t, '2')
    const comped = await t.as('mesera', (ctx) => compItem(ctx, orderId, cervezas, { reason: 'partido' }))
    expect(comped.totals).toMatchObject({ total: 46000, comps: { count: 3, value: 41000 } })

    await t.as('mesera', (ctx) => requestBill(ctx, orderId))
    const back = await t.as('cajero', (ctx) => uncompItem(ctx, orderId, cervezas))
    expect(back.order.items.find((i) => i.id === cervezas)).toMatchObject({ lineTotal: 20000, taxAmount: INC(20000), comp: null })
    expect(back.order.totals.total).toBe(66000)
    // Subió lo que se cobra: la pre-cuenta se reabre
    expect(back.billReopened).toBe(true)
    await expect(t.as('cajero', (ctx) => uncompItem(ctx, orderId, cervezas))).rejects.toMatchObject({ code: 'item_not_comp' })
    await expect(t.as('mesera', (ctx) => compItem(ctx, orderId, cervezas, { reason: 'otro', note: ' ' }))).rejects.toMatchObject({
      code: 'comp_note_required'
    })
    const otro = await t.as('mesera', (ctx) => compItem(ctx, orderId, cervezas, { reason: 'otro', note: 'Cumpleaños de la mesa' }))
    expect(otro.items.find((i) => i.id === cervezas)!.comp).toMatchObject({ reason: 'otro', note: 'Cumpleaños de la mesa' })
  })

  it('partes iguales: la cortesía no entra en las partes y la suma cuadra con lo cobrable', async () => {
    const { orderId } = await promoOrder(t, '3')
    const dues: number[] = []
    for (let i = 0; i < 3; i++) {
      const balance = (await t.as('cajero', (ctx) => getBill(ctx, orderId))).order.totals.balance
      const amount = i === 2 ? balance : Math.ceil(balance / (3 - i))
      const r = await t.as('cajero', (ctx) => chargeOrder(ctx, orderId, { split: { kind: 'equal', parts: 3 }, tenders: [{ method: 'efectivo', amount }] }))
      dues.push(r.due)
    }
    expect(dues).toEqual([22000, 22000, 22000])
    expect((await t.as('cajero', (ctx) => getOrderView(ctx, orderId))).status).toBe('closed')
  })

  it('por ítem: la cortesía no es cobrable; lo demás sí, y con abonos no se regala por debajo de lo pagado', async () => {
    const { orderId, laguna, margaritas, cervezas } = await promoOrder(t, '4')
    await expect(
      t.as('cajero', (ctx) => chargeOrder(ctx, orderId, { split: { kind: 'items', itemIds: [laguna] }, tenders: [{ method: 'efectivo', amount: 1 }] }))
    ).rejects.toMatchObject({ code: 'invalid_items' })
    const r = await t.as('cajero', (ctx) =>
      chargeOrder(ctx, orderId, { split: { kind: 'items', itemIds: [margaritas] }, tenders: [{ method: 'nequi', amount: 46000, reference: 'NQ-1234' }] })
    )
    expect(r.due).toBe(46000)
    // Lo ya pagado por ítem no se regala
    await expect(t.as('mesera', (ctx) => compItem(ctx, orderId, margaritas, { reason: 'casa' }))).rejects.toMatchObject({ code: 'item_paid' })
    // Abono por orden de 15.000: regalar las cervezas (20.000) dejaría el total en 46.000 < 61.000 pagado
    await t.as('cajero', (ctx) => chargeOrder(ctx, orderId, { split: { kind: 'full' }, tenders: [{ method: 'efectivo', amount: 15000 }] }))
    await expect(t.as('mesera', (ctx) => compItem(ctx, orderId, cervezas, { reason: 'casa' }))).rejects.toMatchObject({ code: 'comp_below_paid' })
  })

  it('una cuenta toda en cortesía se cierra sin cobro y el documento POS la muestra en $0', async () => {
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table('5') }))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('PIC-EMP'), qty: 1, comp: { reason: 'casa' } }]))
    await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    await expect(
      t.as('cajero', (ctx) => chargeOrder(ctx, o.id, { split: { kind: 'full' }, tenders: [{ method: 'efectivo', amount: 1 }] }))
    ).rejects.toMatchObject({ code: 'nothing_to_charge' })
    const r = await t.as('cajero', (ctx) => closeZeroBalance(ctx, o.id))
    expect(r.closed).toBe(true)
    const [doc] = await t.as('cajero', ({ tx }) => tx.select().from(fiscalDocuments).where(eq(fiscalDocuments.id, r.fiscalDocument.id)))
    expect(doc!.payload).toMatchObject({ total: 0, taxTotal: 0, courtesies: { count: 1, listValue: 14000 } })
    expect(doc!.payload.lines[0]).toMatchObject({ description: 'Quesadillas (cortesía)', total: 0, courtesy: { reason: 'Cortesía de la casa', listValue: 14000 } })
    // Con saldo pendiente no se cierra así
    const { orderId } = await promoOrder(t, '6')
    await expect(t.as('cajero', (ctx) => closeZeroBalance(ctx, orderId))).rejects.toMatchObject({ code: 'balance_pending' })
  })

  it('el dashboard suma las cortesías del día a precio de carta, por motivo', async () => {
    const d = await t.as('admin', (ctx) => dashboardToday(ctx))
    expect(d.comps.count).toBeGreaterThanOrEqual(5)
    expect(d.comps.value).toBeGreaterThan(0)
    expect(d.comps.byReason.map((r) => r.reason)).toEqual(expect.arrayContaining(['promo', 'casa']))
    const promo = d.comps.byReason.find((r) => r.reason === 'promo')!
    expect(promo.value).toBe(promo.count * 21000)
  })

  it('la base exige la cortesía completa y la línea en $0', async () => {
    const { laguna } = await promoOrder(t, '7')
    const { orderItems } = await import('../server/db/schema')
    await expect(t.as('admin', ({ tx }) => tx.update(orderItems).set({ lineTotal: 5000 }).where(eq(orderItems.id, laguna)))).rejects.toMatchObject({
      cause: { code: '23514' }
    })
    await expect(t.as('admin', ({ tx }) => tx.update(orderItems).set({ compBy: null }).where(eq(orderItems.id, laguna)))).rejects.toMatchObject({
      cause: { code: '23514' }
    })
  })
})

describe('cuentas en barra: a nombre, sin mesa', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('barra')
  })

  it('exigen nombre, no se repiten abiertas y salen con el nombre en caja y en la TV', async () => {
    await expect(t.as('mesera', (ctx) => createOrder(ctx, { channel: 'barra' }))).rejects.toMatchObject({ code: 'tab_name_required' })
    await expect(t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar', tabName: 'Juan' }))).rejects.toMatchObject({ code: 'tab_name_not_allowed' })
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'barra', tabName: '  Juan en la barra ' }))
    expect(o).toMatchObject({ channel: 'barra', tabName: 'Juan en la barra', tableId: null })
    await expect(t.as('mesera', (ctx) => createOrder(ctx, { channel: 'barra', tabName: 'JUAN en la barra' }))).rejects.toMatchObject({
      code: 'tab_name_taken',
      data: { orderId: o.id }
    })
    // Reintento de la cola offline con el mismo id: devuelve la misma cuenta
    expect((await t.as('mesera', (ctx) => createOrder(ctx, { id: o.id, channel: 'barra', tabName: 'Juan en la barra' }))).id).toBe(o.id)

    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('CER-HEI'), qty: 1, modifierIds: [t.modifier('cerveza', 0)] }]))
    await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    const open = await t.as('cajero', (ctx) => listOpenOrders(ctx))
    expect(open.find((x) => x.id === o.id)).toMatchObject({ channel: 'barra', tabName: 'Juan en la barra', tableLabel: null })
    const { tickets } = await t.as('cocina', (ctx) => getTickets(ctx))
    expect(tickets.find((x) => x.orderId === o.id)).toMatchObject({ channel: 'barra', tabName: 'Juan en la barra' })

    // Cobrada, el nombre se libera
    await t.as('cajero', (ctx) => openSession(ctx, 0))
    await t.as('cajero', (ctx) => chargeOrder(ctx, o.id, { split: { kind: 'full' }, tenders: [{ method: 'efectivo', amount: 9000 }] }))
    const again = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'barra', tabName: 'Juan en la barra' }))
    expect(again.id).not.toBe(o.id)
  })

  it('GET /api/tables trae quién abrió y el último envío de mesas y cuentas en barra, sin leer cada orden', async () => {
    const mesa = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table('9') }))
    const tab = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'barra', tabName: 'Mafe' }))
    let floor = await t.as('mesera', (ctx) => listTables(ctx))
    expect(floor.tables.find((x) => x.label === '9')!.order).toMatchObject({ openedBy: { id: t.users.mesera, name: 'Camila' }, lastSentAt: null })
    expect(floor.tabs.find((x) => x.order.id === tab.id)).toMatchObject({ tabName: 'Mafe', state: 'ocupada', order: { openedBy: { name: 'Camila' }, lastSentAt: null } })

    await t.as('mesera', (ctx) => addItems(ctx, mesa.id, [{ productId: t.product('JUG-LIM'), qty: 1 }]))
    const first = await t.as('mesera', (ctx) => sendOrder(ctx, mesa.id))
    await t.as('mesera', (ctx) => addItems(ctx, mesa.id, [{ productId: t.product('PIC-PAS'), qty: 1, course: 2 }]))
    await t.as('mesera', (ctx) => sendOrder(ctx, mesa.id, { holdCourses: [2] }))
    await t.as('mesera', (ctx) => fireCourse(ctx, mesa.id, 2))
    floor = await t.as('mesera', (ctx) => listTables(ctx))
    const view = await t.as('mesera', (ctx) => getOrderView(ctx, mesa.id))
    // El más reciente entre envíos y disparos de curso
    const latest = view.items.flatMap((i) => [i.sentAt, i.firedAt]).filter((x): x is string => !!x).sort().at(-1)
    expect(floor.tables.find((x) => x.label === '9')!.order!.lastSentAt).toBe(latest)
    expect(Date.parse(latest!)).toBeGreaterThan(Date.parse(view.items.find((i) => i.id === first.sent[0])!.sentAt!) - 1)
  })

  it('la base no acepta nombre fuera de barra ni barra sin nombre', async () => {
    const base = { tenantId: t.id, number: 9000, openedBy: t.users.mesera }
    const loc = await t.as('admin', async ({ tx }) => (await tx.select({ id: orders.locationId }).from(orders).limit(1))[0]!.id)
    await expect(
      t.as('admin', ({ tx }) => tx.insert(orders).values({ ...base, id: uuidv7(), locationId: loc, channel: 'llevar', tabName: 'X' }))
    ).rejects.toMatchObject({ cause: { code: '23514' } })
    await expect(
      t.as('admin', ({ tx }) => tx.insert(orders).values({ ...base, id: uuidv7(), number: 9001, locationId: loc, channel: 'barra' }))
    ).rejects.toMatchObject({ cause: { code: '23514' } })
  })
})
