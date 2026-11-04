import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { categories, products, stations } from '../server/db/schema'
import { createCategory, createStation, deleteStation, reassignStation } from '../server/domain/admin'
import { listStations } from '../server/domain/kitchen'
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

describe('admin: estaciones (borrar y reasignar)', () => {
  let t: TestTenant
  let other: TestTenant
  beforeAll(async () => {
    t = await createTenant('est')
    other = await createTenant('est-b')
  })
  afterAll(() => closeDb())

  it('borrar una estación en uso responde 409 station_in_use con conteo', async () => {
    const [barra] = await t.as('admin', (ctx) => listStations(ctx))
    const f = await failure(t.as('admin', (ctx) => deleteStation(ctx, barra!.id)))
    expect(f?.status).toBe(409)
    expect(f?.code).toBe('station_in_use')
    expect((f?.data as { products: number }).products).toBeGreaterThan(0)
  })

  it('borrar una estación libre funciona; la última responde 409 last_station', async () => {
    const extra = await t.as('admin', (ctx) => createStation(ctx, { name: 'Pase libre' }))
    await t.as('admin', (ctx) => deleteStation(ctx, extra.id))
    const solo = await createTenant('est-solo')
    const all = await solo.as('admin', (ctx) => listStations(ctx))
    // Se deja una sola estación: la segunda se fusiona en la primera y se borra
    await solo.as('admin', (ctx) => reassignStation(ctx, all[1]!.id, all[0]!.id))
    await solo.as('admin', (ctx) => deleteStation(ctx, all[1]!.id))
    const f = await failure(solo.as('admin', (ctx) => deleteStation(ctx, all[0]!.id)))
    expect(f?.status).toBe(409)
    expect(f?.code).toBe('last_station')
  })

  it('reasignar mueve productos, categorías e ítems; después se puede borrar', async () => {
    const all = await t.as('admin', (ctx) => listStations(ctx))
    const [from, to] = [all[0]!, all[1]!]
    const cat = await t.as('admin', (ctx) => createCategory(ctx, { name: 'Con estación', defaultStationId: from.id }))
    const before = await t.as('admin', async ({ tx }) => (await tx.select().from(products).where(eq(products.stationId, from.id))).length)
    expect(before).toBeGreaterThan(0)
    const moved = await t.as('admin', (ctx) => reassignStation(ctx, from.id, to.id))
    expect(moved.products).toBe(before)
    expect(moved.categories).toBeGreaterThan(0)
    const left = await t.as('admin', async ({ tx }) => ({
      p: (await tx.select().from(products).where(eq(products.stationId, from.id))).length,
      c: (await tx.select().from(categories).where(eq(categories.defaultStationId, from.id))).length,
      cat: (await tx.select().from(categories).where(eq(categories.id, cat.id)))[0]!.defaultStationId
    }))
    expect(left).toEqual({ p: 0, c: 0, cat: to.id })
    await t.as('admin', (ctx) => deleteStation(ctx, from.id))
    const rest = await t.as('admin', (ctx) => listStations(ctx))
    expect(rest.map((s) => s.id)).not.toContain(from.id)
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
