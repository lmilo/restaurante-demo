import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { and, asc, count, eq, inArray, ne, sql } from 'drizzle-orm'
import type { Role, TenantSettings } from '../../shared/types'
import {
  categories,
  diningTables,
  floors,
  modifierGroups,
  modifiers,
  orderItems,
  orders,
  productModifierGroups,
  products,
  quickNotes,
  stations,
  tenants,
  users
} from '../db/schema'
import type { TenantCtx } from '../db/tenant'
import { CH, ALL_STAFF_CHANNELS } from './channels'
import { badRequest, conflict, notFound } from './errors'
import { availability, loadModifierTree, loadTenant } from './menu'
import { defaultLocationId } from './orders'
import { qrActorId } from './qrOrders'

/** Cambios de carta: la mesera y el QR refrescan el menú */
function emitMenuUpdated(ctx: TenantCtx, entity: string, id: string) {
  ctx.emit({ type: 'menu.updated', channels: [CH.menu, CH.waiter, 'kitchen'], payload: { entity, id } })
}

function pick<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>
}

/** PATCH sin ningún campo válido: 400 claro en vez de «No values to set» de drizzle (500) */
function pickChanges<T extends object>(obj: T): Partial<T> {
  const patch = pick(obj)
  if (Object.keys(patch).length === 0) throw badRequest('empty_patch', 'No hay cambios para guardar')
  return patch
}

// ---------------------------------------------------------------- estaciones

export async function createStation(ctx: TenantCtx, input: { name: string; sort?: number }) {
  const [row] = await ctx.tx
    .insert(stations)
    .values({ tenantId: ctx.tenantId, locationId: await defaultLocationId(ctx), name: input.name, sort: input.sort ?? 0 })
    .returning()
  emitMenuUpdated(ctx, 'station', row!.id)
  return row!
}

export async function updateStation(ctx: TenantCtx, id: string, input: { name?: string; sort?: number }) {
  const [row] = await ctx.tx.update(stations).set(pickChanges(input)).where(eq(stations.id, id)).returning()
  if (!row) throw notFound('Estación')
  emitMenuUpdated(ctx, 'station', id)
  return row
}

async function stationUsage(ctx: TenantCtx, id: string) {
  const [[p], [c], [i], [pending]] = await Promise.all([
    ctx.tx.select({ n: count() }).from(products).where(eq(products.stationId, id)),
    ctx.tx.select({ n: count() }).from(categories).where(eq(categories.defaultStationId, id)),
    ctx.tx.select({ n: count() }).from(orderItems).where(eq(orderItems.stationId, id)),
    ctx.tx.select({ n: count() }).from(orderItems).where(and(eq(orderItems.stationId, id), eq(orderItems.status, 'sent')))
  ])
  return { products: p!.n, categories: c!.n, orderItems: i!.n, pending: pending!.n }
}

async function requireStation(ctx: TenantCtx, id: string) {
  const [row] = await ctx.tx.select().from(stations).where(eq(stations.id, id))
  if (!row) throw notFound('Estación')
  return row
}

/** Solo se asigna a productos y categorías una estación activa (404 si no existe en el tenant, 409 si está inactiva) */
async function assertStationActive(ctx: TenantCtx, id: string) {
  const row = await requireStation(ctx, id)
  if (!row.active) throw conflict('station_inactive', `La estación ${row.name} está inactiva: reactívala o elige otra`)
}

/**
 * Quita una estación sin tocar la historia: sin ningún order_item se borra de verdad; con historia
 * se desactiva (`active=false`) y deja de ofrecerse, pero los pedidos pasados siguen resolviendo su nombre.
 * 409 station_has_pending (ítems enviados sin recoger), last_station (es la última activa; va antes porque
 * no habría a dónde reasignar) o station_in_use (aún tiene productos o categorías: reasignar antes).
 */
export async function deleteStation(ctx: TenantCtx, id: string) {
  const station = await requireStation(ctx, id)
  const usage = await stationUsage(ctx, id)
  if (usage.pending) throw conflict('station_has_pending', 'La estación tiene pedidos sin recoger: espera a que salgan', usage)
  if (station.active) {
    const [activeCount] = await ctx.tx.select({ n: count() }).from(stations).where(eq(stations.active, true))
    if (activeCount!.n <= 1) throw conflict('last_station', 'No puedes quitar la última estación activa')
  }
  if (usage.products || usage.categories) {
    throw conflict('station_in_use', 'La estación tiene productos o categorías: reasígnalos antes de quitarla', usage)
  }
  emitMenuUpdated(ctx, 'station', id)
  if (usage.orderItems === 0) {
    await ctx.tx.delete(stations).where(eq(stations.id, id))
    return { id, result: 'deleted' as const }
  }
  await ctx.tx.update(stations).set({ active: false }).where(eq(stations.id, id))
  return { id, result: 'deactivated' as const }
}

export async function reactivateStation(ctx: TenantCtx, id: string) {
  await requireStation(ctx, id)
  const [row] = await ctx.tx.update(stations).set({ active: true }).where(eq(stations.id, id)).returning()
  emitMenuUpdated(ctx, 'station', id)
  return row!
}

/**
 * Pasa los productos y las categorías (defaultStationId) de `fromId` a `toId` para que `fromId` quede
 * libre y se pueda quitar. NUNCA toca order_items: la estación que preparó un pedido es historia.
 * El destino debe estar activa. Todo dentro del tenant (RLS + FK compuestas).
 */
export async function reassignStation(ctx: TenantCtx, fromId: string, toId: string) {
  if (fromId === toId) throw badRequest('same_station', 'Elige una estación distinta')
  await requireStation(ctx, fromId)
  await assertStationActive(ctx, toId)
  const prods = await ctx.tx.update(products).set({ stationId: toId }).where(eq(products.stationId, fromId)).returning({ id: products.id })
  const cats = await ctx.tx.update(categories).set({ defaultStationId: toId }).where(eq(categories.defaultStationId, fromId)).returning({ id: categories.id })
  emitMenuUpdated(ctx, 'station', toId)
  return { products: prods.length, categories: cats.length }
}

// ---------------------------------------------------------------- categorías

export async function listCategories(ctx: TenantCtx) {
  return ctx.tx.select().from(categories).orderBy(asc(categories.sort))
}

export async function createCategory(ctx: TenantCtx, input: { name: string; sort?: number; defaultStationId?: string | null }) {
  if (input.defaultStationId) await assertStationActive(ctx, input.defaultStationId)
  const [row] = await ctx.tx
    .insert(categories)
    .values({ tenantId: ctx.tenantId, name: input.name, sort: input.sort ?? 0, defaultStationId: input.defaultStationId ?? null })
    .returning()
  emitMenuUpdated(ctx, 'category', row!.id)
  return row!
}

export async function updateCategory(
  ctx: TenantCtx,
  id: string,
  input: { name?: string; sort?: number; defaultStationId?: string | null; active?: boolean }
) {
  const patch = pickChanges(input)
  if (patch.defaultStationId) await assertStationActive(ctx, patch.defaultStationId)
  const [row] = await ctx.tx.update(categories).set(patch).where(eq(categories.id, id)).returning()
  if (!row) throw notFound('Categoría')
  emitMenuUpdated(ctx, 'category', id)
  return row
}

// ---------------------------------------------------------------- productos

export interface ProductInput {
  categoryId: string
  name: string
  description?: string | null
  allergens?: string[]
  price: number
  taxCode?: 'INC8' | 'IVA19' | 'EXCL'
  stationId?: string | null
  imageUrl?: string | null
  sort?: number
  sku?: string | null
  isAvailable?: boolean
  portionsLeft?: number | null
  isDaily?: boolean
  modifierGroupIds?: string[]
}

export async function listProducts(ctx: TenantCtx) {
  const rows = await ctx.tx.select().from(products).orderBy(asc(products.sort), asc(products.name))
  const tree = await loadModifierTree(ctx)
  return rows.map((p) => ({
    ...p,
    ...availability(p),
    isAvailable: p.isAvailable,
    modifierGroupIds: (tree.get(p.id) ?? []).map((g) => g.id)
  }))
}

async function setProductGroups(ctx: TenantCtx, productId: string, groupIds: string[]) {
  if (groupIds.length) {
    const unsatisfiable = (await activeOptionCounts(ctx, [...new Set(groupIds)])).filter((g) => g.active && g.options < g.minSelect)
    if (unsatisfiable.length) throw unsatisfiableGroup(unsatisfiable[0]!)
  }
  await ctx.tx.delete(productModifierGroups).where(eq(productModifierGroups.productId, productId))
  if (groupIds.length) {
    await ctx.tx
      .insert(productModifierGroups)
      .values([...new Set(groupIds)].map((groupId, sort) => ({ tenantId: ctx.tenantId, productId, groupId, sort })))
  }
}

async function resolveStation(ctx: TenantCtx, categoryId: string, stationId?: string | null) {
  if (stationId) {
    await assertStationActive(ctx, stationId)
    return stationId
  }
  const [cat] = await ctx.tx.select().from(categories).where(eq(categories.id, categoryId))
  if (!cat) throw notFound('Categoría')
  if (cat.defaultStationId) {
    await assertStationActive(ctx, cat.defaultStationId)
    return cat.defaultStationId
  }
  throw badRequest('station_required', 'Indica la estación (la categoría no tiene una por defecto)')
}

export async function createProduct(ctx: TenantCtx, input: ProductInput) {
  const { modifierGroupIds, ...data } = input
  const [row] = await ctx.tx
    .insert(products)
    .values({
      tenantId: ctx.tenantId,
      ...data,
      allergens: data.allergens ?? [],
      stationId: await resolveStation(ctx, input.categoryId, input.stationId)
    })
    .returning()
  if (modifierGroupIds) await setProductGroups(ctx, row!.id, modifierGroupIds)
  await assertNoNegativeLine(ctx, [row!.id])
  emitMenuUpdated(ctx, 'product', row!.id)
  return row!
}

export async function updateProduct(ctx: TenantCtx, id: string, input: Partial<ProductInput>) {
  const { modifierGroupIds, ...data } = input
  const patch = pick(data)
  if (Object.keys(patch).length === 0 && modifierGroupIds === undefined) throw badRequest('empty_patch', 'No hay cambios para guardar')
  if (patch.stationId) await assertStationActive(ctx, patch.stationId)
  const [row] = await ctx.tx
    .update(products)
    .set({ ...patch, stationId: patch.stationId ?? undefined, updatedAt: new Date() })
    .where(eq(products.id, id))
    .returning()
  if (!row) throw notFound('Producto')
  if (modifierGroupIds) await setProductGroups(ctx, id, modifierGroupIds)
  // Bajar el precio puede dejar una línea en negativo con el mayor descuento posible
  if (patch.price !== undefined) await assertNoNegativeLine(ctx, [id])
  emitMenuUpdated(ctx, 'product', id)
  return row
}

// ---------------------------------------------------------------- modificadores

export async function listModifierGroups(ctx: TenantCtx) {
  const groups = await ctx.tx.select().from(modifierGroups).orderBy(asc(modifierGroups.sort))
  const mods = await ctx.tx.select().from(modifiers).orderBy(asc(modifiers.sort))
  return groups.map((g) => ({ ...g, modifiers: mods.filter((m) => m.groupId === g.id) }))
}

function checkMinMax(min: number, max: number) {
  if (min < 0 || max < 1 || min > max) throw badRequest('invalid_min_max', 'Debe cumplirse 0 <= mínimo <= máximo y máximo >= 1')
}

interface GroupCount {
  id: string
  name: string
  minSelect: number
  active: boolean
  /** Opciones activas del grupo */
  options: number
}

async function activeOptionCounts(ctx: TenantCtx, groupIds: string[]): Promise<GroupCount[]> {
  const groups = await ctx.tx.select().from(modifierGroups).where(inArray(modifierGroups.id, groupIds))
  const mods = await ctx.tx
    .select({ groupId: modifiers.groupId })
    .from(modifiers)
    .where(and(inArray(modifiers.groupId, groupIds), eq(modifiers.active, true)))
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    minSelect: g.minSelect,
    active: g.active,
    options: mods.filter((m) => m.groupId === g.id).length
  }))
}

function unsatisfiableGroup(g: Pick<GroupCount, 'id' | 'name' | 'minSelect' | 'options'>) {
  return badRequest(
    'modifier_group_unsatisfiable',
    `El grupo "${g.name}" exige elegir ${g.minSelect} pero solo tiene ${g.options} opción(es) activa(s)`,
    { groupId: g.id, min: g.minSelect, options: g.options }
  )
}

/**
 * Peor caso de una línea: el precio base más los mayores descuentos que se pueden
 * elegir (hasta maxSelect por grupo). Si baja de 0, pedir ese producto rompería el
 * CHECK de la base: se rechaza al configurar, no al pedir.
 */
export async function assertNoNegativeLine(ctx: TenantCtx, productIds: string[]) {
  if (!productIds.length) return
  const prods = await ctx.tx.select().from(products).where(inArray(products.id, productIds))
  const tree = await loadModifierTree(ctx, productIds)
  for (const p of prods) {
    let worst = p.price
    for (const g of tree.get(p.id) ?? []) {
      const discounts = g.modifiers.map((m) => m.priceDelta).filter((d) => d < 0).sort((a, b) => a - b)
      worst += discounts.slice(0, g.maxSelect).reduce((a, b) => a + b, 0)
    }
    if (worst < 0) {
      throw badRequest('negative_price', `Con los descuentos de sus modificadores, "${p.name}" podría quedar con precio negativo`, {
        productId: p.id,
        worstUnitPrice: worst
      })
    }
  }
}

async function productsOfGroup(ctx: TenantCtx, groupId: string) {
  const links = await ctx.tx.select({ id: productModifierGroups.productId }).from(productModifierGroups).where(eq(productModifierGroups.groupId, groupId))
  return links.map((l) => l.id)
}

export async function createModifierGroup(
  ctx: TenantCtx,
  input: { name: string; minSelect: number; maxSelect: number; sort?: number; modifiers?: { name: string; priceDelta?: number }[] }
) {
  checkMinMax(input.minSelect, input.maxSelect)
  // Un grupo recién creado sin opciones es un cascarón: se valida cuando se enlaza a un producto
  if (input.modifiers?.length && input.minSelect > input.modifiers.length) {
    throw unsatisfiableGroup({ id: '', name: input.name, minSelect: input.minSelect, options: input.modifiers.length })
  }
  const [g] = await ctx.tx
    .insert(modifierGroups)
    .values({ tenantId: ctx.tenantId, name: input.name, minSelect: input.minSelect, maxSelect: input.maxSelect, sort: input.sort ?? 0 })
    .returning()
  if (input.modifiers?.length) {
    await ctx.tx.insert(modifiers).values(
      input.modifiers.map((m, sort) => ({ tenantId: ctx.tenantId, groupId: g!.id, name: m.name, priceDelta: m.priceDelta ?? 0, sort }))
    )
  }
  emitMenuUpdated(ctx, 'modifier_group', g!.id)
  return (await listModifierGroups(ctx)).find((x) => x.id === g!.id)!
}

export async function updateModifierGroup(
  ctx: TenantCtx,
  id: string,
  input: { name?: string; minSelect?: number; maxSelect?: number; sort?: number; active?: boolean }
) {
  const [current] = await ctx.tx.select().from(modifierGroups).where(eq(modifierGroups.id, id))
  if (!current) throw notFound('Grupo de modificadores')
  checkMinMax(input.minSelect ?? current.minSelect, input.maxSelect ?? current.maxSelect)
  const patch = pickChanges(input)
  if (input.minSelect !== undefined || input.active === true) {
    const [c] = await activeOptionCounts(ctx, [id])
    const min = input.minSelect ?? current.minSelect
    if (min > c!.options && (input.active ?? current.active)) throw unsatisfiableGroup({ ...c!, minSelect: min })
  }
  await ctx.tx.update(modifierGroups).set(patch).where(eq(modifierGroups.id, id))
  if (input.maxSelect !== undefined) await assertNoNegativeLine(ctx, await productsOfGroup(ctx, id))
  emitMenuUpdated(ctx, 'modifier_group', id)
  return (await listModifierGroups(ctx)).find((x) => x.id === id)!
}

export async function createModifier(ctx: TenantCtx, input: { groupId: string; name: string; priceDelta?: number; sort?: number }) {
  const [group] = await ctx.tx.select({ id: modifierGroups.id }).from(modifierGroups).where(eq(modifierGroups.id, input.groupId))
  if (!group) throw notFound('Grupo de modificadores')
  const [row] = await ctx.tx
    .insert(modifiers)
    .values({ tenantId: ctx.tenantId, groupId: input.groupId, name: input.name, priceDelta: input.priceDelta ?? 0, sort: input.sort ?? 0 })
    .returning()
  await assertNoNegativeLine(ctx, await productsOfGroup(ctx, input.groupId))
  emitMenuUpdated(ctx, 'modifier', row!.id)
  return row!
}

export async function updateModifier(ctx: TenantCtx, id: string, input: { name?: string; priceDelta?: number; sort?: number; active?: boolean }) {
  const [row] = await ctx.tx.update(modifiers).set(pickChanges(input)).where(eq(modifiers.id, id)).returning()
  if (!row) throw notFound('Modificador')
  if (input.active === false) {
    // Quitar una opción no puede dejar al grupo exigiendo más de las que quedan
    const [c] = await activeOptionCounts(ctx, [row.groupId])
    if (c && c.active && c.options < c.minSelect) throw unsatisfiableGroup(c)
  }
  if (input.priceDelta !== undefined || input.active === true) await assertNoNegativeLine(ctx, await productsOfGroup(ctx, row.groupId))
  emitMenuUpdated(ctx, 'modifier', id)
  return row
}

// ---------------------------------------------------------------- notas rápidas

export interface QuickNoteInput {
  text: string
  scope: 'global' | 'category' | 'product'
  categoryId?: string | null
  productId?: string | null
  sort?: number
  active?: boolean
}

export async function listQuickNotes(ctx: TenantCtx) {
  return ctx.tx.select().from(quickNotes).orderBy(asc(quickNotes.scope), asc(quickNotes.sort), asc(quickNotes.text))
}

/** El alcance decide qué referencia lleva: global ninguna, category su categoría, product su producto */
function normalizeScope(input: Pick<QuickNoteInput, 'scope' | 'categoryId' | 'productId'>) {
  if (input.scope === 'category' && !input.categoryId) throw badRequest('category_required', 'Una nota de categoría necesita categoryId')
  if (input.scope === 'product' && !input.productId) throw badRequest('product_required', 'Una nota de producto necesita productId')
  return {
    scope: input.scope,
    categoryId: input.scope === 'category' ? input.categoryId! : null,
    productId: input.scope === 'product' ? input.productId! : null
  }
}

export async function createQuickNote(ctx: TenantCtx, input: QuickNoteInput) {
  const [row] = await ctx.tx
    .insert(quickNotes)
    .values({ tenantId: ctx.tenantId, text: input.text, sort: input.sort ?? 0, active: input.active ?? true, ...normalizeScope(input) })
    .returning()
  emitMenuUpdated(ctx, 'quick_note', row!.id)
  return row!
}

export async function updateQuickNote(ctx: TenantCtx, id: string, input: Partial<QuickNoteInput>) {
  const [current] = await ctx.tx.select().from(quickNotes).where(eq(quickNotes.id, id))
  if (!current) throw notFound('Nota rápida')
  const scope = normalizeScope({
    scope: input.scope ?? current.scope,
    categoryId: input.categoryId !== undefined ? input.categoryId : current.categoryId,
    productId: input.productId !== undefined ? input.productId : current.productId
  })
  const [row] = await ctx.tx
    .update(quickNotes)
    .set({ ...pick({ text: input.text, sort: input.sort, active: input.active }), ...scope })
    .where(eq(quickNotes.id, id))
    .returning()
  emitMenuUpdated(ctx, 'quick_note', id)
  return row!
}

// ---------------------------------------------------------------- mesas

export function newQrToken() {
  return randomBytes(16).toString('base64url')
}

function emitTablesUpdated(ctx: TenantCtx, id: string) {
  ctx.emit({ type: 'tables.updated', channels: [CH.waiter, CH.cashier], payload: { tableId: id } })
}

export async function listAdminTables(ctx: TenantCtx) {
  return ctx.tx.select().from(diningTables).orderBy(asc(diningTables.sort), asc(diningTables.label))
}

export interface TableInput {
  label: string
  seats?: number
  shape?: 'round' | 'square' | 'rect'
  posX?: number
  posY?: number
  sort?: number
  floorId?: string
}

/** Misma etiqueta sin importar mayúsculas ni espacios de borde (igual que el índice único) */
const sameLabel = (label: string) => sql`lower(btrim(${diningTables.label})) = lower(btrim(${label}))`

export async function createTable(ctx: TenantCtx, input: TableInput) {
  const floorId = input.floorId ?? (await ctx.tx.select().from(floors).limit(1))[0]?.id
  if (!floorId) throw badRequest('no_floor', 'No hay salón creado')
  const [dup] = await ctx.tx.select().from(diningTables).where(sameLabel(input.label))
  if (dup) throw conflict('label_taken', 'Ya existe una mesa con ese nombre')
  const [row] = await ctx.tx
    .insert(diningTables)
    .values({ tenantId: ctx.tenantId, ...input, floorId, qrToken: newQrToken() })
    .returning()
  emitTablesUpdated(ctx, row!.id)
  return row!
}

export async function updateTable(ctx: TenantCtx, id: string, input: Partial<TableInput> & { active?: boolean }) {
  if (input.label) {
    const [dup] = await ctx.tx.select().from(diningTables).where(and(sameLabel(input.label), ne(diningTables.id, id)))
    if (dup) throw conflict('label_taken', 'Ya existe una mesa con ese nombre')
  }
  if (input.active === false) {
    // Sin esta guarda la mesa sale del salón y su cuenta abierta queda huérfana, imposible de cobrar desde el mapa
    const [open] = await ctx.tx.select({ label: diningTables.label }).from(orders).innerJoin(diningTables, eq(diningTables.id, orders.tableId)).where(and(eq(orders.tableId, id), eq(orders.status, 'open'))).limit(1)
    if (open) throw conflict('table_has_open_order', `La mesa ${open.label} tiene una cuenta abierta. Ciérrala o muévela antes de desactivarla.`)
  }
  const [row] = await ctx.tx.update(diningTables).set(pickChanges(input)).where(eq(diningTables.id, id)).returning()
  if (!row) throw notFound('Mesa')
  emitTablesUpdated(ctx, id)
  return row
}

/** Invalida el QR impreso anterior */
export async function regenerateQr(ctx: TenantCtx, id: string) {
  const [row] = await ctx.tx.update(diningTables).set({ qrToken: newQrToken() }).where(eq(diningTables.id, id)).returning()
  if (!row) throw notFound('Mesa')
  emitTablesUpdated(ctx, id)
  return row
}

// ---------------------------------------------------------------- usuarios

const PIN_RE = /^\d{4}$/

export function userView(u: typeof users.$inferSelect) {
  return { id: u.id, name: u.name, role: u.role, active: u.active, createdAt: u.createdAt.toISOString() }
}

export async function listUsers(ctx: TenantCtx) {
  // El usuario sistema del pedido por QR no es una persona: no se lista ni se edita
  return (await ctx.tx.select().from(users).where(ne(users.id, qrActorId(ctx.tenantId))).orderBy(asc(users.name))).map(userView)
}

export async function createUser(ctx: TenantCtx, input: { name: string; role: Role; pin: string }) {
  // Sin unicidad de PIN: el login exige userId, y comprobarla obligaba a un bcrypt por usuario
  // y le revelaba al admin el PIN de otra persona («ese PIN ya lo usa alguien»)
  if (!PIN_RE.test(input.pin)) throw badRequest('invalid_pin', 'El PIN debe tener 4 dígitos')
  const [row] = await ctx.tx
    .insert(users)
    .values({ tenantId: ctx.tenantId, name: input.name, role: input.role, pinHash: await bcrypt.hash(input.pin, 10) })
    .returning()
  return userView(row!)
}

/**
 * Protege al último admin activo. Bloquea las filas de los admins activos en esta misma
 * transacción: dos admins que se desactivan a la vez se serializan y el segundo ve al
 * primero ya inactivo (sin el bloqueo ambos pasaban la validación por separado).
 */
async function assertNotLastAdmin(ctx: TenantCtx, targetId: string) {
  const admins = await ctx.tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'admin'), eq(users.active, true)))
    .orderBy(asc(users.id))
    .for('update')
  if (!admins.some((a) => a.id === targetId)) return
  if (admins.every((a) => a.id === targetId)) {
    throw conflict('last_admin', 'Debe quedar al menos un administrador activo')
  }
}

export async function updateUser(ctx: TenantCtx, id: string, input: { name?: string; role?: Role; pin?: string; active?: boolean }) {
  const { pin, ...rest } = input
  const patch: Partial<typeof users.$inferInsert> = pick(rest)
  if (Object.keys(patch).length === 0 && pin === undefined) throw badRequest('empty_patch', 'No hay cambios para guardar')
  if (pin !== undefined) {
    if (!PIN_RE.test(pin)) throw badRequest('invalid_pin', 'El PIN debe tener 4 dígitos')
    patch.pinHash = await bcrypt.hash(pin, 10)
  }
  if (id === ctx.actorId && (input.active === false || (input.role && input.role !== 'admin'))) {
    throw conflict('cannot_demote_self', 'No puedes desactivarte ni quitarte el rol de admin')
  }
  if (input.active === false || (input.role && input.role !== 'admin')) await assertNotLastAdmin(ctx, id)
  // Rol, PIN o estado cambian quién puede operar: revoca sesiones y tokens de marco vigentes
  const revokes = pin !== undefined || input.role !== undefined || input.active !== undefined
  const [row] = await ctx.tx
    .update(users)
    .set(revokes ? { ...patch, sessionVersion: sql`${users.sessionVersion} + 1` } : patch)
    .where(eq(users.id, id))
    .returning()
  if (!row) throw notFound('Usuario')
  return userView(row)
}

// ---------------------------------------------------------------- ajustes del tenant

export async function getSettings(ctx: TenantCtx) {
  const t = await loadTenant(ctx)
  return { slug: t.slug, name: t.name, nit: t.nit, taxRegime: t.taxRegime, fiscalProvider: t.fiscalProvider, fiscalConfig: t.fiscalConfig, settings: t.settings }
}

export interface SettingsPatch {
  brand?: { name?: string; logoUrl?: string | null; tagline?: string | null; colors?: Partial<TenantSettings['brand']['colors']>; fonts?: TenantSettings['brand']['fonts'] }
  tipsEnabled?: boolean
  qrOrderingOnlyOpenTable?: boolean
  kitchenThresholds?: Partial<TenantSettings['kitchenThresholds']>
  timezone?: string
  payments?: Partial<TenantSettings['payments']>
}

export async function updateSettings(ctx: TenantCtx, patch: SettingsPatch) {
  const t = await loadTenant(ctx)
  const { modules: _modules, ...s } = t.settings
  const next: Omit<TenantSettings, 'modules'> = {
    brand: { ...s.brand, ...pick({ name: patch.brand?.name, logoUrl: patch.brand?.logoUrl, tagline: patch.brand?.tagline, fonts: patch.brand?.fonts }), colors: { ...s.brand.colors, ...pick(patch.brand?.colors ?? {}) } },
    tipsEnabled: patch.tipsEnabled ?? s.tipsEnabled,
    qrOrderingOnlyOpenTable: patch.qrOrderingOnlyOpenTable ?? s.qrOrderingOnlyOpenTable,
    kitchenThresholds: { ...s.kitchenThresholds, ...pick(patch.kitchenThresholds ?? {}) },
    timezone: patch.timezone ?? s.timezone,
    payments: { ...s.payments, ...pick(patch.payments ?? {}) }
  }
  if (next.kitchenThresholds.warnMin >= next.kitchenThresholds.lateMin) {
    throw badRequest('invalid_thresholds', 'warnMin debe ser menor que lateMin')
  }
  await ctx.tx.update(tenants).set({ settings: next }).where(eq(tenants.id, ctx.tenantId))
  ctx.emit({ type: 'settings.updated', channels: ALL_STAFF_CHANNELS, payload: {} })
  return getSettings(ctx)
}
