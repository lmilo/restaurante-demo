import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { eventsAfter, toPublicEvent } from '../server/domain/events'
import { addItems, createOrder, sendOrder } from '../server/domain/orders'
import { markSoldOut } from '../server/domain/menu'
import { acquireStreamSlots, STREAM_LIMITS } from '../server/realtime/sse'
import { createTenant, type TestTenant } from './helpers'

describe('replay de eventos filtrado en SQL', () => {
  let t: TestTenant
  let cocina: string
  beforeAll(async () => {
    t = await createTenant('eventos')
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('BEB-JAM'), qty: 1 }, { productId: t.product('TAC-PAS'), qty: 1, modifierIds: [t.modifier('tortilla', 0), t.modifier('picante', 0)] }]))
    const sent = await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    cocina = (sent.order.items.find((i) => i.productId === t.product('TAC-PAS')) as { stationId: string }).stationId
    await t.as('mesera', (ctx) => markSoldOut(ctx, t.product('BEB-HOR')))
  })
  afterAll(() => closeDb())

  it('solo trae eventos de los canales pedidos y lastSeq avanza hasta el último seq aunque no coincida', async () => {
    const all = await t.as('admin', (ctx) => eventsAfter(ctx, 0, ['waiter', 'menu', 'cashier', 'dashboard', 'kitchen']))
    const max = all.lastSeq
    const menu = await t.as('admin', (ctx) => eventsAfter(ctx, 0, ['menu']))
    expect(menu.events.length).toBeGreaterThan(0)
    expect(menu.events.every((e) => e.channels.includes('menu'))).toBe(true)
    expect(menu.lastSeq).toBe(max)
    const none = await t.as('admin', (ctx) => eventsAfter(ctx, 0, []))
    expect(none).toEqual({ events: [], lastSeq: max, hasMore: false })
  })

  it('"kitchen" recibe todas las estaciones y kitchen:<id> recibe además las difusiones a "kitchen"', async () => {
    const all = await t.as('cocina', (ctx) => eventsAfter(ctx, 0, ['kitchen']))
    expect(all.events.some((e) => e.channels.includes(`kitchen:${cocina}`))).toBe(true)
    const station = await t.as('cocina', (ctx) => eventsAfter(ctx, 0, [`kitchen:${cocina}`]))
    expect(station.events.some((e) => e.type === 'order.sent')).toBe(true)
    // El agotado va a "kitchen" (difusión): también le llega a la estación
    expect(station.events.some((e) => e.type === 'product.availability_changed')).toBe(true)
  })

  it('paginación: hasMore y lastSeq del último evento de la página', async () => {
    const page = await t.as('admin', (ctx) => eventsAfter(ctx, 0, ['waiter', 'menu', 'kitchen', 'cashier', 'dashboard'], 1))
    expect(page.hasMore).toBe(true)
    expect(page.events).toHaveLength(1)
    expect(page.lastSeq).toBe(page.events[0]!.seq)
  })

  it('el stream público no expone actor, orden ni datos internos', async () => {
    const menu = await t.as('admin', (ctx) => eventsAfter(ctx, 0, ['menu']))
    const raw = menu.events.find((e) => e.type === 'product.availability_changed')!
    expect(raw.actorId).toBeTruthy()
    const pub = toPublicEvent({ ...raw, orderId: 'x', payload: { ...raw.payload, orderId: 'secreto', tableId: 'mesa' } })
    expect(pub.actorId).toBeNull()
    expect(pub.orderId).toBeNull()
    expect(pub.channels).toEqual(['menu'])
    expect(Object.keys(pub.payload)).toEqual(['products'])
  })
})

describe('cupos de conexiones SSE', () => {
  it('rechaza con 429 al llenar una llave sin reservar las demás, y libera una sola vez', () => {
    const key = { key: `test-ip-${Date.now()}`, max: 2 }
    const r1 = acquireStreamSlots([key])
    const r2 = acquireStreamSlots([key])
    expect(() => acquireStreamSlots([key])).toThrowError(expect.objectContaining({ statusCode: 429, code: 'too_many_streams' }))
    r1()
    r1() // idempotente: no libera de más
    const r3 = acquireStreamSlots([key])
    expect(() => acquireStreamSlots([key])).toThrow()
    r2()
    r3()
    expect(STREAM_LIMITS.publicPerIp).toBeGreaterThan(1)
  })
})
