import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { and, asc, eq, ne } from 'drizzle-orm'
import type { Role, TenantSettings } from '../../shared/types'
import {
  categories,
  diningTables,
  floors,
  modifierGroups,
  modifiers,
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

/** Cambios de carta: la mesera y el QR refrescan el menú */
function emitMenuUpdated(ctx: TenantCtx, entity: string, id: string) {
  ctx.emit({ type: 'menu.updated', channels: [CH.menu, CH.waiter, 'kitchen'], payload: { entity, id } })
}

function pick<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>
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
  const [row] = await ctx.tx.update(stations).set(pick(input)).where(eq(stations.id, id)).returning()
  if (!row) throw notFound('Estación')
  emitMenuUpdated(ctx, 'station', id)
  return row
}

// ---------------------------------------------------------------- categorías

export async function listCategories(ctx: TenantCtx) {
  return ctx.tx.select().from(categories).orderBy(asc(categories.sort))
}

export async function createCategory(ctx: TenantCtx, input: { name: string; sort?: number; defaultStationId?: string | null }) {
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
  const [row] = await ctx.tx.update(categories).set(pick(input)).where(eq(categories.id, id)).returning()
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
  await ctx.tx.delete(productModifierGroups).where(eq(productModifierGroups.productId, productId))
  if (groupIds.length) {
    await ctx.tx
      .insert(productModifierGroups)
      .values([...new Set(groupIds)].map((groupId, sort) => ({ tenantId: ctx.tenantId, productId, groupId, sort })))
  }
}

async function resolveStation(ctx: TenantCtx, categoryId: string, stationId?: string | null) {
  if (stationId) return stationId
  const [cat] = await ctx.tx.select().from(categories).where(eq(categories.id, categoryId))
  if (!cat) throw notFound('Categoría')
  if (cat.defaultStationId) return cat.defaultStationId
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
  emitMenuUpdated(ctx, 'product', row!.id)
  return row!
}

export async function updateProduct(ctx: TenantCtx, id: string, input: Partial<ProductInput>) {
  const { modifierGroupIds, ...data } = input
  const patch = pick(data)
  const [row] = await ctx.tx
    .update(products)
    .set({ ...patch, stationId: patch.stationId ?? undefined, updatedAt: new Date() })
    .where(eq(products.id, id))
    .returning()
  if (!row) throw notFound('Producto')
  if (modifierGroupIds) await setProductGroups(ctx, id, modifierGroupIds)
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

export async function createModifierGroup(
  ctx: TenantCtx,
  input: { name: string; minSelect: number; maxSelect: number; sort?: number; modifiers?: { name: string; priceDelta?: number }[] }
) {
  checkMinMax(input.minSelect, input.maxSelect)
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
  await ctx.tx.update(modifierGroups).set(pick(input)).where(eq(modifierGroups.id, id))
  emitMenuUpdated(ctx, 'modifier_group', id)
  return (await listModifierGroups(ctx)).find((x) => x.id === id)!
}

export async function createModifier(ctx: TenantCtx, input: { groupId: string; name: string; priceDelta?: number; sort?: number }) {
  const [row] = await ctx.tx
    .insert(modifiers)
    .values({ tenantId: ctx.tenantId, groupId: input.groupId, name: input.name, priceDelta: input.priceDelta ?? 0, sort: input.sort ?? 0 })
    .returning()
  emitMenuUpdated(ctx, 'modifier', row!.id)
  return row!
}

export async function updateModifier(ctx: TenantCtx, id: string, input: { name?: string; priceDelta?: number; sort?: number; active?: boolean }) {
  const [row] = await ctx.tx.update(modifiers).set(pick(input)).where(eq(modifiers.id, id)).returning()
  if (!row) throw notFound('Modificador')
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

export async function createTable(ctx: TenantCtx, input: TableInput) {
  const floorId = input.floorId ?? (await ctx.tx.select().from(floors).limit(1))[0]?.id
  if (!floorId) throw badRequest('no_floor', 'No hay salón creado')
  const [dup] = await ctx.tx.select().from(diningTables).where(eq(diningTables.label, input.label))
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
    const [dup] = await ctx.tx.select().from(diningTables).where(and(eq(diningTables.label, input.label), ne(diningTables.id, id)))
    if (dup) throw conflict('label_taken', 'Ya existe una mesa con ese nombre')
  }
  const [row] = await ctx.tx.update(diningTables).set(pick(input)).where(eq(diningTables.id, id)).returning()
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
  return (await ctx.tx.select().from(users).orderBy(asc(users.name))).map(userView)
}

/** El login acepta solo el PIN: dos usuarios activos no pueden compartirlo */
async function assertPinFree(ctx: TenantCtx, pin: string, exceptId?: string) {
  const all = await ctx.tx.select().from(users).where(eq(users.active, true))
  for (const u of all) {
    if (u.id !== exceptId && (await bcrypt.compare(pin, u.pinHash))) throw conflict('pin_taken', 'Ese PIN ya lo usa otra persona')
  }
}

export async function createUser(ctx: TenantCtx, input: { name: string; role: Role; pin: string }) {
  if (!PIN_RE.test(input.pin)) throw badRequest('invalid_pin', 'El PIN debe tener 4 dígitos')
  await assertPinFree(ctx, input.pin)
  const [row] = await ctx.tx
    .insert(users)
    .values({ tenantId: ctx.tenantId, name: input.name, role: input.role, pinHash: await bcrypt.hash(input.pin, 10) })
    .returning()
  return userView(row!)
}

export async function updateUser(ctx: TenantCtx, id: string, input: { name?: string; role?: Role; pin?: string; active?: boolean }) {
  const { pin, ...rest } = input
  const patch: Partial<typeof users.$inferInsert> = pick(rest)
  if (pin !== undefined) {
    if (!PIN_RE.test(pin)) throw badRequest('invalid_pin', 'El PIN debe tener 4 dígitos')
    await assertPinFree(ctx, pin, id)
    patch.pinHash = await bcrypt.hash(pin, 10)
  }
  if (id === ctx.actorId && (input.active === false || (input.role && input.role !== 'admin'))) {
    throw conflict('cannot_demote_self', 'No puedes desactivarte ni quitarte el rol de admin')
  }
  const [row] = await ctx.tx.update(users).set(patch).where(eq(users.id, id)).returning()
  if (!row) throw notFound('Usuario')
  return userView(row)
}

// ---------------------------------------------------------------- ajustes del tenant

export async function getSettings(ctx: TenantCtx) {
  const t = await loadTenant(ctx)
  return { name: t.name, nit: t.nit, taxRegime: t.taxRegime, fiscalProvider: t.fiscalProvider, fiscalConfig: t.fiscalConfig, settings: t.settings }
}

export interface SettingsPatch {
  brand?: { name?: string; logoUrl?: string | null; colors?: Partial<TenantSettings['brand']['colors']> }
  tipsEnabled?: boolean
  kitchenThresholds?: Partial<TenantSettings['kitchenThresholds']>
  timezone?: string
  payments?: Partial<TenantSettings['payments']>
}

export async function updateSettings(ctx: TenantCtx, patch: SettingsPatch) {
  const t = await loadTenant(ctx)
  const s = t.settings
  const next: TenantSettings = {
    brand: { ...s.brand, ...pick({ name: patch.brand?.name, logoUrl: patch.brand?.logoUrl }), colors: { ...s.brand.colors, ...pick(patch.brand?.colors ?? {}) } },
    tipsEnabled: patch.tipsEnabled ?? s.tipsEnabled,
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
