import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { diningTables, orderEvents, orderItems, orders, users } from '../server/db/schema'
import { updateSettings, listUsers } from '../server/domain/admin'
import { getMenu } from '../server/domain/menu'
import { addItems, createOrder, sendOrder } from '../server/domain/orders'
import { listTables } from '../server/domain/tables'
import { QR_MAX_UNITS, QR_RATE, ensureQrActor, qrActorId, qrOrderInput, qrOrderLimiter, submitQrOrder } from '../server/domain/qrOrders'
import { createRateLimiter } from '../server/utils/rateLimit'
import { createTenant, setPortions, setTestModules, type TestTenant } from './helpers'

type Line = { productId: string; qty: number; modifierIds?: string[]; note?: string }

describe('pedido desde el QR de mesa', () => {
  let t: TestTenant
  let other: TestTenant
  beforeAll(async () => {
    t = await createTenant('qr')
    other = await createTenant('qr-otro')
  })
  afterAll(() => closeDb())
  // Cada test restaura los ajustes al terminar
  afterEach(async () => {
    for (const x of [t, other]) {
      await setTestModules(x, { qrOrdering: false })
      await x.as('admin', (ctx) => updateSettings(ctx, { qrOrderingOnlyOpenTable: false }))
    }
  })

  const enable = (x: TestTenant, onlyOpenTable = false) =>
    setTestModules(x, { qrOrdering: true }).then(() => x.as('admin', (ctx) => updateSettings(ctx, { qrOrderingOnlyOpenTable: onlyOpenTable })))
  const tokenOf = (x: TestTenant, label: string) =>
    x.as('admin', async ({ tx }) => (await tx.select({ q: diningTables.qrToken }).from(diningTables).where(eq(diningTables.id, x.table(label))))[0]!.q)
  /** Cada llamada es un cliente distinto (IP propia) con su clave de idempotencia */
  const order = async (x: TestTenant, label: string, items: Line[], ip = `ip-${randomUUID()}`, key = randomUUID()) =>
    submitQrOrder({ token: await tokenOf(x, label), ip, order: qrOrderInput.parse({ items, idempotencyKey: key }) })
  const itemsOf = (x: TestTenant, orderId: string) => x.as('admin', ({ tx }) => tx.select().from(orderItems).where(eq(orderItems.orderId, orderId)))
  const openOrderOf = (x: TestTenant, label: string) =>
    x.as('admin', async ({ tx }) => (await tx.select().from(orders).where(and(eq(orders.tableId, x.table(label)), eq(orders.status, 'open'))))[0])

  it('con qrOrdering=false responde 404 module_disabled y no crea nada', async () => {
    await expect(order(t, '1', [{ productId: t.product('CAL-TIN'), qty: 1 }])).rejects.toMatchObject({ statusCode: 404, code: 'module_disabled' })
    expect(await openOrderOf(t, '1')).toBeUndefined()
  })

  it('mesa libre: abre una orden canal qr, envía directo a la estación y no deja rastro interno en la respuesta', async () => {
    await enable(t)
    const bud = t.product('CER-BUD')
    const r = await order(t, '2', [
      { productId: t.product('CAL-TIN'), qty: 2, note: 'sin azúcar' },
      { productId: bud, qty: 1, modifierIds: [t.modifier('cerveza', 2)] }
    ])
    expect(r).toMatchObject({ tableLabel: '2', opened: true, rejected: [] })
    expect(r.sent).toEqual([{ name: 'Tinto', qty: 2 }, { name: 'Budweiser', qty: 1 }])
    // El precio lo calcula el servidor: 2×3000 + (7000 + 3000 michelada)
    expect(r.total).toBe(16000)
    expect(JSON.stringify(r)).not.toMatch(/stationId|actor|openedBy|cost|sku/i)

    const o = (await openOrderOf(t, '2'))!
    expect(o.channel).toBe('qr')
    expect(o.openedBy).toBe(qrActorId(t.id))
    const items = await itemsOf(t, o.id)
    expect(items.every((i) => i.status === 'sent' && i.createdBy === qrActorId(t.id))).toBe(true)
    expect(items.find((i) => i.notes === 'sin azúcar')).toBeTruthy()

    const events = await t.as('admin', ({ tx }) => tx.select().from(orderEvents).where(eq(orderEvents.orderId, o.id)))
    const types = events.map((e) => e.type)
    expect(types).toEqual(expect.arrayContaining(['order.opened', 'order.items_added', 'order.sent', 'order.qr_ordered']))
    const sent = events.find((e) => e.type === 'order.sent')!
    expect(sent.channels.some((c) => c.startsWith('kitchen:'))).toBe(true)
    expect(events.find((e) => e.type === 'order.qr_ordered')!.payload).toMatchObject({ tableLabel: '2', opened: true, units: 3 })

    // El mapa de la mesera ve la mesa ocupada por un pedido QR
    const map = await t.as('mesera', (ctx) => listTables(ctx))
    expect(map.tables.find((x) => x.id === t.table('2'))!.order).toMatchObject({ id: o.id, channel: 'qr' })
  })

  it('mesa con orden abierta: cuelga de ella y NO envía los borradores de la mesera', async () => {
    await enable(t)
    const mine = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table('3') }))
    const draft = await t.as('mesera', (ctx) => addItems(ctx, mine.id, [{ productId: t.product('CAL-CAP'), qty: 1 }]))
    const r = await order(t, '3', [{ productId: t.product('CAL-TIN'), qty: 1 }])
    expect(r.opened).toBe(false)
    expect(r.sent).toEqual([{ name: 'Tinto', qty: 1 }])
    const items = await itemsOf(t, mine.id)
    expect(items).toHaveLength(2)
    expect(items.find((i) => i.id === draft.itemIds[0])!.status).toBe('draft')
    expect(items.find((i) => i.nameSnapshot === 'Tinto')!.status).toBe('sent')
    expect((await openOrderOf(t, '3'))!.channel).toBe('mesa')
  })

  it('agotado: el ítem vuelve rechazado y el resto sale; si nada sale en mesa libre, no queda la mesa ocupada', async () => {
    await enable(t)
    await setPortions(t, 'PIC-EMP', 0)
    const mixed = await order(t, '4', [{ productId: t.product('PIC-EMP'), qty: 1 }, { productId: t.product('CAL-TIN'), qty: 1 }])
    expect(mixed.rejected).toEqual([{ name: 'Quesadillas', qty: 1, reason: 'portions_exhausted' }])
    expect(mixed.sent).toEqual([{ name: 'Tinto', qty: 1 }])

    const alone = await order(t, '5', [{ productId: t.product('PIC-EMP'), qty: 1 }])
    expect(alone).toMatchObject({ opened: true, sent: [], total: 0 })
    expect(alone.rejected).toHaveLength(1)
    expect(await openOrderOf(t, '5')).toBeUndefined()
    await setPortions(t, 'PIC-EMP', 24)
  })

  it('qrOrderingOnlyOpenTable: mesa sin orden abierta → 409 table_not_open; con orden abierta pasa', async () => {
    await enable(t, true)
    await expect(order(t, '6', [{ productId: t.product('CAL-TIN'), qty: 1 }])).rejects.toMatchObject({ statusCode: 409, code: 'table_not_open' })
    expect(await openOrderOf(t, '6')).toBeUndefined()
    await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table('6') }))
    const r = await order(t, '6', [{ productId: t.product('CAL-TIN'), qty: 1 }])
    expect(r.sent).toHaveLength(1)
  })

  it('idempotencia: reintentar con la misma clave no duplica; la misma clave con otro cuerpo es 422', async () => {
    await enable(t)
    const key = randomUUID()
    const ip = `ip-${randomUUID()}`
    const line = [{ productId: t.product('CAL-TIN'), qty: 1 }]
    const a = await order(t, '7', line, ip, key)
    const b = await order(t, '7', line, ip, key)
    expect(b).toEqual(a)
    expect(await itemsOf(t, (await openOrderOf(t, '7'))!.id)).toHaveLength(1)
    await expect(order(t, '7', [{ productId: t.product('CAL-TIN'), qty: 2 }], ip, key)).rejects.toMatchObject({ statusCode: 422, code: 'idempotency_key_reused' })
  })

  it('límite de tasa: el 4.º envío de la misma IP y mesa en la ventana es 429; otra IP u otra mesa no', async () => {
    await enable(t)
    const ip = `ip-${randomUUID()}`
    for (let i = 0; i < QR_RATE.max; i++) await order(t, '8', [{ productId: t.product('CAL-TIN'), qty: 1 }], ip)
    await expect(order(t, '8', [{ productId: t.product('CAL-TIN'), qty: 1 }], ip)).rejects.toMatchObject({ statusCode: 429, code: 'too_many_orders' })
    await expect(order(t, '9', [{ productId: t.product('CAL-TIN'), qty: 1 }], ip)).resolves.toBeTruthy()
    await expect(order(t, '8', [{ productId: t.product('CAL-TIN'), qty: 1 }])).resolves.toBeTruthy()
  })

  it('H-4: reintentar un pedido con la misma clave no gasta cupo del límite', async () => {
    await enable(t)
    const ip = `ip-${randomUUID()}`
    const key = randomUUID()
    const line = [{ productId: t.product('CAL-TIN'), qty: 1 }]
    await order(t, '8', line, ip, key)
    for (let i = 0; i < QR_RATE.max * 2; i++) await order(t, '8', line, ip, key)
    // Quedan QR_RATE.max - 1 cupos: un pedido nuevo todavía pasa
    await expect(order(t, '8', line, ip)).resolves.toBeTruthy()
  })

  it('el limitador libera la ventana con el tiempo', () => {
    const l = createRateLimiter(2, 1000)
    expect(l.hit('k', 0).ok && l.hit('k', 10).ok).toBe(true)
    expect(l.hit('k', 500)).toMatchObject({ ok: false, retryAfterMs: 500 })
    expect(l.hit('k', 1001).ok).toBe(true)
  })

  it('topes del cuerpo: más de 20 unidades, cantidad 21, 21 líneas y nota de 141 caracteres se rechazan', () => {
    const p = randomUUID()
    const parse = (items: object[]) => qrOrderInput.safeParse({ items, idempotencyKey: randomUUID() }).success
    expect(parse([{ productId: p, qty: QR_MAX_UNITS }])).toBe(true)
    expect(parse([{ productId: p, qty: 12 }, { productId: p, qty: 9 }])).toBe(false)
    expect(parse([{ productId: p, qty: QR_MAX_UNITS + 1 }])).toBe(false)
    expect(parse(Array.from({ length: 21 }, () => ({ productId: p, qty: 1 })))).toBe(false)
    expect(parse([{ productId: p, qty: 1, note: 'x'.repeat(141) }])).toBe(false)
    expect(parse([])).toBe(false)
  })

  it('un modificador que no es del producto o un grupo obligatorio vacío se rechazan sin crear nada', async () => {
    await enable(t)
    await expect(order(t, '10', [{ productId: t.product('CER-BUD'), qty: 1 }])).rejects.toMatchObject({ code: 'modifier_group_selection' })
    await expect(order(t, '10', [{ productId: t.product('CAL-TIN'), qty: 1, modifierIds: [t.modifier('cerveza', 0)] }])).rejects.toMatchObject({ code: 'invalid_modifier' })
    expect(await openOrderOf(t, '10')).toBeUndefined()
  })

  it('RLS: un token solo escribe en su tenant y nadie más ve la orden ni al usuario sistema', async () => {
    await enable(t)
    await enable(other)
    const r = await order(other, '1', [{ productId: other.product('CAL-TIN'), qty: 1 }])
    expect(r.sent).toHaveLength(1)
    // El producto de otro tenant no existe para este token
    await expect(order(t, '11', [{ productId: other.product('CAL-TIN'), qty: 1 }])).rejects.toMatchObject({ code: 'invalid_product' })
    expect(await openOrderOf(t, '11')).toBeUndefined()
    // Cada tenant tiene su propio usuario sistema; ninguno ve el del otro
    expect(qrActorId(t.id)).not.toBe(qrActorId(other.id))
    const seenFromT = await t.as('admin', ({ tx }) => tx.select({ id: users.id }).from(users).where(eq(users.id, qrActorId(other.id))))
    expect(seenFromT).toEqual([])
    const orderSeen = await t.as('admin', ({ tx }) => tx.select({ id: orders.id }).from(orders).where(eq(orders.openedBy, qrActorId(other.id))))
    expect(orderSeen).toEqual([])
  })

  it('el usuario sistema es inactivo, único por tenant, sin PIN usable y no aparece en la lista de usuarios', async () => {
    await enable(t)
    await order(t, '12', [{ productId: t.product('CAL-TIN'), qty: 1 }])
    const again = await t.as('admin', (ctx) => ensureQrActor(ctx))
    expect(again).toBe(qrActorId(t.id))
    const rows = await t.as('admin', ({ tx }) => tx.select().from(users).where(eq(users.name, 'Cliente (QR)')))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ active: false, role: 'mesero', pinHash: '!' })
    const listed = await t.as('admin', (ctx) => listUsers(ctx))
    expect(listed.some((u) => u.name === 'Cliente (QR)')).toBe(false)
  })

  it('la carta pública no filtra el ajuste qrOrderingOnlyOpenTable', async () => {
    await enable(t, true)
    const menu = await t.as('admin', (ctx) => getMenu(ctx, { publicView: true }))
    expect(JSON.stringify(menu)).not.toContain('qrOrderingOnlyOpenTable')
  })
})
