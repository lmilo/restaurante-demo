import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { modifierGroups, modifiers, productModifierGroups } from '../server/db/schema'
import { withTenant } from '../server/db/tenant'
import {
  createCategory,
  createModifier,
  createModifierGroup,
  createProduct,
  createStation,
  createTable,
  createUser,
  updateCategory,
  updateModifier,
  updateModifierGroup,
  updateProduct,
  updateStation,
  updateTable,
  updateUser
} from '../server/domain/admin'
import { addItems, createOrder } from '../server/domain/orders'
import { createTenant, type TestTenant } from './helpers'

/** drizzle envuelve el error de pg: el código y el índice viven en `cause` */
async function pgFailure(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    const c = (e as { cause?: { code?: string; constraint_name?: string } }).cause
    return { code: c?.code, constraint: c?.constraint_name }
  }
  return null
}

describe('admin: nombres únicos por tenant (migración 0006)', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('uniq')
  })
  afterAll(() => closeDb())

  it('categoría duplicada: sin importar mayúsculas ni espacios de borde', async () => {
    await t.as('admin', (ctx) => createCategory(ctx, { name: 'Entradas' }))
    expect(await pgFailure(t.as('admin', (ctx) => createCategory(ctx, { name: '  entradas ' })))).toEqual({
      code: '23505',
      constraint: 'categories_tenant_name_uq'
    })
  })

  it('producto, estación y renombrar a un nombre existente', async () => {
    expect((await pgFailure(t.as('admin', (ctx) => createStation(ctx, { name: 'BARRA' }))))?.constraint).toBe('stations_tenant_name_uq')
    const cat = await t.as('admin', (ctx) => createCategory(ctx, { name: 'Otra' }))
    const station = await t.as('admin', (ctx) => createStation(ctx, { name: 'Estación extra' }))
    expect(
      (await pgFailure(t.as('admin', (ctx) => createProduct(ctx, { categoryId: cat.id, name: ' laguna AZUL ', price: 1000, stationId: station.id }))))?.constraint
    ).toBe('products_tenant_name_uq')
    expect((await pgFailure(t.as('admin', (ctx) => updateCategory(ctx, cat.id, { name: 'cervezas' }))))?.constraint).toBe('categories_tenant_name_uq')
    const st = await t.as('admin', (ctx) => createStation(ctx, { name: 'Pase' }))
    expect((await pgFailure(t.as('admin', (ctx) => updateStation(ctx, st.id, { name: 'cocina' }))))?.constraint).toBe('stations_tenant_name_uq')
  })

  it('mesa: la etiqueta no se repite aunque cambie la capitalización', async () => {
    await t.as('admin', (ctx) => createTable(ctx, { label: 'Terraza A' }))
    await expect(t.as('admin', (ctx) => createTable(ctx, { label: ' terraza a' }))).rejects.toMatchObject({ code: 'label_taken' })
    const other = await t.as('admin', (ctx) => createTable(ctx, { label: 'Terraza B' }))
    await expect(t.as('admin', (ctx) => updateTable(ctx, other.id, { label: 'TERRAZA A' }))).rejects.toMatchObject({ code: 'label_taken' })
  })

  it('usuario: único entre activos; uno inactivo libera el nombre', async () => {
    const a = await t.as('admin', (ctx) => createUser(ctx, { name: 'Luisa', role: 'mesero', pin: '1357' }))
    expect((await pgFailure(t.as('admin', (ctx) => createUser(ctx, { name: ' luisa', role: 'cajero', pin: '2468' }))))?.constraint).toBe('users_tenant_name_active_uq')
    await t.as('admin', (ctx) => updateUser(ctx, a.id, { active: false }))
    const b = await t.as('admin', (ctx) => createUser(ctx, { name: 'Luisa', role: 'mesero', pin: '1357' }))
    // Reactivar a la primera chocaría con la segunda
    expect((await pgFailure(t.as('admin', (ctx) => updateUser(ctx, a.id, { active: true }))))?.constraint).toBe('users_tenant_name_active_uq')
    expect(b.id).not.toBe(a.id)
  })
})

describe('admin: PATCH sin campos válidos', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('vacio')
  })

  it('devuelve 400 empty_patch en vez de «No values to set»', async () => {
    const cat = await t.as('admin', (ctx) => createCategory(ctx, { name: 'Vacía' }))
    const st = await t.as('admin', (ctx) => createStation(ctx, { name: 'EstVacía' }))
    for (const fn of [
      (ctx: Parameters<Parameters<typeof t.as>[1]>[0]) => updateCategory(ctx, cat.id, {}),
      (ctx: Parameters<Parameters<typeof t.as>[1]>[0]) => updateStation(ctx, st.id, {}),
      (ctx: Parameters<Parameters<typeof t.as>[1]>[0]) => updateTable(ctx, t.table('1'), {}),
      (ctx: Parameters<Parameters<typeof t.as>[1]>[0]) => updateProduct(ctx, t.product('JUG-LIM'), {}),
      (ctx: Parameters<Parameters<typeof t.as>[1]>[0]) => updateUser(ctx, t.users.mesera, {})
    ]) {
      await expect(t.as('admin', fn)).rejects.toMatchObject({ statusCode: 400, code: 'empty_patch' })
    }
  })
})

describe('admin: modificadores', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('mods')
  })

  it('grupo con min mayor que sus opciones activas → 400 al crear, al editar y al quitar opciones', async () => {
    await expect(
      t.as('admin', (ctx) => createModifierGroup(ctx, { name: 'Salsa', minSelect: 2, maxSelect: 2, modifiers: [{ name: 'Roja' }] }))
    ).rejects.toMatchObject({ statusCode: 400, code: 'modifier_group_unsatisfiable' })

    const g = await t.as('admin', (ctx) => createModifierGroup(ctx, { name: 'Salsa', minSelect: 1, maxSelect: 2, modifiers: [{ name: 'Roja' }, { name: 'Verde' }] }))
    await expect(t.as('admin', (ctx) => updateModifierGroup(ctx, g.id, { minSelect: 3, maxSelect: 3 }))).rejects.toMatchObject({ code: 'modifier_group_unsatisfiable' })
    await t.as('admin', (ctx) => updateModifier(ctx, g.modifiers[0]!.id, { active: false }))
    await expect(t.as('admin', (ctx) => updateModifier(ctx, g.modifiers[1]!.id, { active: false }))).rejects.toMatchObject({ code: 'modifier_group_unsatisfiable' })
  })

  it('un grupo que no se puede satisfacer no se enlaza a un producto', async () => {
    const g = await t.as('admin', (ctx) => createModifierGroup(ctx, { name: 'Cascarón', minSelect: 1, maxSelect: 1 }))
    await expect(t.as('admin', (ctx) => updateProduct(ctx, t.product('JUG-LIM'), { modifierGroupIds: [g.id] }))).rejects.toMatchObject({
      code: 'modifier_group_unsatisfiable'
    })
  })

  it('descuento que deja la línea en negativo → 400 al configurar', async () => {
    const g = await t.as('admin', (ctx) => createModifierGroup(ctx, { name: 'Promo', minSelect: 0, maxSelect: 1, modifiers: [{ name: 'Mitad', priceDelta: -4000 }] }))
    await t.as('admin', (ctx) => updateProduct(ctx, t.product('JUG-LIM'), { modifierGroupIds: [g.id] }))
    // La limonada vale 8.000: -9.000 la deja en negativo
    await expect(t.as('admin', (ctx) => createModifier(ctx, { groupId: g.id, name: 'Regalo', priceDelta: -9000 }))).rejects.toMatchObject({ code: 'negative_price' })
    await expect(t.as('admin', (ctx) => updateModifier(ctx, g.modifiers[0]!.id, { priceDelta: -9000 }))).rejects.toMatchObject({ code: 'negative_price' })
    await expect(t.as('admin', (ctx) => updateProduct(ctx, t.product('JUG-LIM'), { price: 3000 }))).rejects.toMatchObject({ code: 'negative_price' })
  })

  it('si el dato ya existía en la base, pedir el producto es 400 y no 500', async () => {
    const gid = await t.as('admin', async ({ tx, tenantId }) => {
      const [g] = await tx.insert(modifierGroups).values({ tenantId, name: 'Mala', minSelect: 0, maxSelect: 1 }).returning()
      const [m] = await tx.insert(modifiers).values({ tenantId, groupId: g!.id, name: 'Absurdo', priceDelta: -50_000 }).returning()
      await tx.insert(productModifierGroups).values({ tenantId, productId: t.product('CAL-TIN'), groupId: g!.id, sort: 9 })
      return { g: g!.id, m: m!.id }
    })
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
    await expect(t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('CAL-TIN'), qty: 1, modifierIds: [gid.m] }]))).rejects.toMatchObject({
      statusCode: 400,
      code: 'negative_price'
    })
    // y nada quedó a medias
    const left = await t.as('admin', ({ tx }) => tx.select().from(productModifierGroups).where(and(eq(productModifierGroups.groupId, gid.g))))
    expect(left).toHaveLength(1)
  })
})

describe('admin: último admin activo', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('lastadmin')
  })

  it('no se desactiva ni se degrada al único admin activo', async () => {
    await expect(t.as('cajero', (ctx) => updateUser(ctx, t.users.admin, { active: false }))).rejects.toMatchObject({ statusCode: 409, code: 'last_admin' })
    await expect(t.as('cajero', (ctx) => updateUser(ctx, t.users.admin, { role: 'mesero' }))).rejects.toMatchObject({ code: 'last_admin' })
  })

  it('dos admins que se desactivan a la vez: uno de los dos queda activo', async () => {
    const b = await t.as('admin', (ctx) => createUser(ctx, { name: 'Segundo admin', role: 'admin', pin: '9753' }))
    const results = await Promise.allSettled([
      withTenant(t.id, (ctx) => updateUser(ctx, b.id, { active: false }), { actorId: t.users.admin }),
      withTenant(t.id, (ctx) => updateUser(ctx, t.users.admin, { active: false }), { actorId: b.id })
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(failed.reason).toMatchObject({ code: expect.stringMatching(/^(last_admin|cannot_demote_self)$/) })
  })
})
