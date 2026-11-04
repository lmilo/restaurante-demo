import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { categories, orderItems, products, stations } from '../server/db/schema'
import {
  createCategory,
  createProduct,
  createStation,
  deleteStation,
  listCategories,
  reactivateStation,
  reassignStation,
  updateCategory,
  updateProduct
} from '../server/domain/admin'
import { listStations } from '../server/domain/kitchen'
import { getMenu } from '../server/domain/menu'
import { addItems, createOrder, pickupItems, sendOrder } from '../server/domain/orders'
import { createTenant, type TestTenant } from './helpers'

const failure = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    const d = e as { statusCode?: number; code?: string; data?: Record<string, unknown> }
    return { status: d.statusCode, code: d.code, data: d.data }
  }
  return null
}

describe('admin: estaciones (reasignar, quitar y desactivar)', () => {
  let t: TestTenant
  let other: TestTenant
  let categoryId: string
  beforeAll(async () => {
    t = await createTenant('est')
    other = await createTenant('est-b')
    categoryId = (await t.as('admin', (ctx) => listCategories(ctx)))[0]!.id
  })
  afterAll(() => closeDb())

  /** Estación nueva con un producto, enviado a cocina (y recogido si `pickup`): deja historia */
  async function stationWithHistory(name: string, pickup: boolean) {
    const st = await t.as('admin', (ctx) => createStation(ctx, { name }))
    const product = await t.as('admin', (ctx) => createProduct(ctx, { categoryId, name: `Plato ${name}`, price: 10000, stationId: st.id }))
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: product.id, qty: 1 }]))
    await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    if (pickup) await t.as('mesera', (ctx) => pickupItems(ctx, o.id))
    return { st, product, orderId: o.id }
  }
  const itemStations = (orderId: string) =>
    t.as('admin', async ({ tx }) => (await tx.select({ s: orderItems.stationId }).from(orderItems).where(eq(orderItems.orderId, orderId))).map((r) => r.s))

  it('quitar una estación en uso responde 409 station_in_use con conteo', async () => {
    const [barra] = await t.as('admin', (ctx) => listStations(ctx))
    const f = await failure(t.as('admin', (ctx) => deleteStation(ctx, barra!.id)))
    expect(f?.status).toBe(409)
    expect(f?.code).toBe('station_in_use')
    expect((f?.data as { products: number }).products).toBeGreaterThan(0)
  })

  it('sin ningún ítem de orden se borra de verdad; la última activa responde 409 last_station', async () => {
    const extra = await t.as('admin', (ctx) => createStation(ctx, { name: 'Pase libre' }))
    expect(await t.as('admin', (ctx) => deleteStation(ctx, extra.id))).toMatchObject({ result: 'deleted' })
    expect(await t.as('admin', async ({ tx }) => (await tx.select().from(stations).where(eq(stations.id, extra.id))).length)).toBe(0)

    const solo = await createTenant('est-solo')
    const all = await solo.as('admin', (ctx) => listStations(ctx))
    await solo.as('admin', (ctx) => reassignStation(ctx, all[1]!.id, all[0]!.id))
    await solo.as('admin', (ctx) => deleteStation(ctx, all[1]!.id))
    const f = await failure(solo.as('admin', (ctx) => deleteStation(ctx, all[0]!.id)))
    expect(f?.status).toBe(409)
    expect(f?.code).toBe('last_station')
  })

  it('reasignar mueve productos y categorías, y NUNCA toca los ítems de órdenes', async () => {
    const { st: from, product, orderId } = await stationWithHistory('Origen', true)
    const to = (await t.as('admin', (ctx) => listStations(ctx))).find((s) => s.name === 'Cocina')!
    const cat = await t.as('admin', (ctx) => createCategory(ctx, { name: 'Con estación', defaultStationId: from.id }))
    const moved = await t.as('admin', (ctx) => reassignStation(ctx, from.id, to.id))
    expect(moved).toEqual({ products: 1, categories: 1 })
    const left = await t.as('admin', async ({ tx }) => ({
      p: (await tx.select().from(products).where(eq(products.id, product.id)))[0]!.stationId,
      cat: (await tx.select().from(categories).where(eq(categories.id, cat.id)))[0]!.defaultStationId
    }))
    expect(left).toEqual({ p: to.id, cat: to.id })
    expect(await itemStations(orderId)).toEqual([from.id])
  })

  it('con historia se desactiva: la historia queda intacta y no aparece en cocina, carta ni selectores', async () => {
    const { st, orderId } = await stationWithHistory('Con historia', true)
    const to = (await t.as('admin', (ctx) => listStations(ctx))).find((s) => s.name === 'Cocina')!
    // Aún tiene un producto: primero hay que reasignar
    expect((await failure(t.as('admin', (ctx) => deleteStation(ctx, st.id))))?.code).toBe('station_in_use')
    await t.as('admin', (ctx) => reassignStation(ctx, st.id, to.id))
    expect(await t.as('admin', (ctx) => deleteStation(ctx, st.id))).toMatchObject({ result: 'deactivated' })

    expect(await itemStations(orderId)).toEqual([st.id])
    expect(await t.as('admin', async ({ tx }) => (await tx.select().from(stations).where(eq(stations.id, st.id)))[0]!.active)).toBe(false)
    expect((await t.as('cocina', (ctx) => listStations(ctx))).map((s) => s.id)).not.toContain(st.id)
    expect((await t.as('mesera', (ctx) => getMenu(ctx, { publicView: false }))).stations!.map((s) => s.id)).not.toContain(st.id)
    // Los tableros históricos y el admin sí resuelven el nombre de la inactiva
    const all = await t.as('admin', (ctx) => listStations(ctx, { includeInactive: true }))
    expect(all.find((s) => s.id === st.id)).toMatchObject({ name: 'Con historia', active: false })
  })

  it('no se puede asignar una estación inactiva a un producto, una categoría ni como destino de reasignación (409)', async () => {
    const { st } = await stationWithHistory('Inactiva', true)
    const to = (await t.as('admin', (ctx) => listStations(ctx))).find((s) => s.name === 'Cocina')!
    await t.as('admin', (ctx) => reassignStation(ctx, st.id, to.id))
    await t.as('admin', (ctx) => deleteStation(ctx, st.id))

    const create = await failure(t.as('admin', (ctx) => createProduct(ctx, { categoryId, name: 'No entra', price: 1000, stationId: st.id })))
    expect(create).toMatchObject({ status: 409, code: 'station_inactive' })
    const anyProduct = t.product('PIC-EMP')
    expect((await failure(t.as('admin', (ctx) => updateProduct(ctx, anyProduct, { stationId: st.id }))))?.code).toBe('station_inactive')
    expect((await failure(t.as('admin', (ctx) => createCategory(ctx, { name: 'Tampoco', defaultStationId: st.id }))))?.code).toBe('station_inactive')
    expect((await failure(t.as('admin', (ctx) => updateCategory(ctx, categoryId, { defaultStationId: st.id }))))?.code).toBe('station_inactive')
    expect((await failure(t.as('admin', (ctx) => reassignStation(ctx, to.id, st.id))))?.code).toBe('station_inactive')

    // Reactivada vuelve a ofrecerse y a aceptar asignaciones
    await t.as('admin', (ctx) => reactivateStation(ctx, st.id))
    expect((await t.as('cocina', (ctx) => listStations(ctx))).map((s) => s.id)).toContain(st.id)
    await expect(t.as('admin', (ctx) => updateProduct(ctx, anyProduct, { stationId: st.id }))).resolves.toBeTruthy()
    await t.as('admin', (ctx) => updateProduct(ctx, anyProduct, { stationId: to.id }))
  })

  it('con ítems enviados sin recoger responde 409 station_has_pending, antes que station_in_use', async () => {
    const { st, orderId } = await stationWithHistory('Pendiente', false)
    const f = await failure(t.as('admin', (ctx) => deleteStation(ctx, st.id)))
    expect(f).toMatchObject({ status: 409, code: 'station_has_pending' })
    expect((f?.data as { pending: number }).pending).toBe(1)
    await t.as('mesera', (ctx) => pickupItems(ctx, orderId))
    // Recogido: el bloqueo pasa a ser el de productos asignados
    expect((await failure(t.as('admin', (ctx) => deleteStation(ctx, st.id))))?.code).toBe('station_in_use')
  })

  it('la última estación ACTIVA no se quita aunque haya inactivas', async () => {
    const solo = await createTenant('est-act')
    const [a, b] = await solo.as('admin', (ctx) => listStations(ctx))
    await solo.as('admin', async ({ tx }) => {
      await tx.update(stations).set({ active: false }).where(eq(stations.id, b!.id))
    })
    expect((await failure(solo.as('admin', (ctx) => deleteStation(ctx, a!.id))))?.code).toBe('last_station')
  })

  it('reasignar a la misma estación es 400', async () => {
    const [s] = await t.as('admin', (ctx) => listStations(ctx))
    expect((await failure(t.as('admin', (ctx) => reassignStation(ctx, s!.id, s!.id))))?.status).toBe(400)
  })

  it('nunca cruza tenants: la estación ajena no existe para este tenant y no se toca', async () => {
    const mine = await t.as('admin', (ctx) => listStations(ctx))
    const theirs = await other.as('admin', (ctx) => listStations(ctx))
    const countOther = () => other.as('admin', async ({ tx }) => (await tx.select().from(products).where(eq(products.stationId, theirs[0]!.id))).length)
    const before = await countOther()
    expect((await failure(t.as('admin', (ctx) => reassignStation(ctx, mine[0]!.id, theirs[0]!.id))))?.status).toBe(404)
    expect((await failure(t.as('admin', (ctx) => reassignStation(ctx, theirs[0]!.id, mine[0]!.id))))?.status).toBe(404)
    expect((await failure(t.as('admin', (ctx) => deleteStation(ctx, theirs[0]!.id))))?.status).toBe(404)
    expect(await countOther()).toBe(before)
    expect(await other.as('admin', async ({ tx }) => (await tx.select().from(stations)).length)).toBe(theirs.length)
  })
})
