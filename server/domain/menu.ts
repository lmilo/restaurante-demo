import { and, asc, eq, inArray } from 'drizzle-orm'
import type { ModuleKey, TenantSettings } from '../../shared/types'
import {
  categories,
  modifierGroups,
  modifiers,
  productModifierGroups,
  products,
  quickNotes,
  stations,
  tenants
} from '../db/schema'
import type { TenantCtx } from '../db/tenant'
import { CH } from './channels'
import { DomainError, badRequest, notFound } from './errors'
import { nextLocalMidnight } from './time'
import { thumbUrl } from '../../shared/utils/image'

type ProductRow = typeof products.$inferSelect

/** Ajustes con los valores por defecto de campos que se agregaron después (tenants viejos no los traen) */
export function withSettingsDefaults(s: Omit<TenantSettings, 'modules'> & { modules?: Partial<TenantSettings['modules']> }): TenantSettings {
  return {
    ...s,
    brand: { ...s.brand, tagline: s.brand.tagline ?? null },
    payments: { ...{ brebKey: null, brebQrUrl: null }, ...s.payments },
    modules: { ...{ cashier: true, qrOrdering: false, publicMenu: false }, ...s.modules },
    qrOrderingOnlyOpenTable: s.qrOrderingOnlyOpenTable ?? false
  }
}

/** Propina efectiva: sin caja no hay cobro, así que se trata como apagada sin importar `tipsEnabled` */
export const tipsActive = (s: TenantSettings) => s.modules.cashier && s.tipsEnabled

/** 404 `module_disabled` si el tenant tiene apagado el módulo */
export async function assertModule(ctx: TenantCtx, key: ModuleKey) {
  if (!(await loadSettings(ctx)).modules[key]) {
    throw new DomainError(404, 'module_disabled', 'Este módulo no está activo en el restaurante')
  }
}

export async function loadTenant(ctx: TenantCtx) {
  const [tenant] = await ctx.tx.select().from(tenants).where(eq(tenants.id, ctx.tenantId))
  if (!tenant) throw notFound('Tenant')
  // Los módulos viven en su columna (solo el proveedor la escribe); la API sigue viéndolos dentro de settings
  return { ...tenant, settings: withSettingsDefaults({ ...tenant.settings, modules: tenant.modules }) }
}

export async function loadSettings(ctx: TenantCtx): Promise<TenantSettings> {
  return (await loadTenant(ctx)).settings
}

export type UnavailableReason = 'sold_out' | 'portions_exhausted' | 'retired'

/** Disponibilidad en vivo: agotado manual vigente, porciones en 0 o retirado de la carta */
export function availability(p: Pick<ProductRow, 'isAvailable' | 'soldOutUntil' | 'portionsLeft'>, now = new Date()) {
  let reason: UnavailableReason | null = null
  if (!p.isAvailable) reason = 'retired'
  else if (p.soldOutUntil && p.soldOutUntil > now) reason = 'sold_out'
  else if (p.portionsLeft !== null && p.portionsLeft <= 0) reason = 'portions_exhausted'
  return {
    available: reason === null,
    unavailableReason: reason,
    soldOutUntil: p.soldOutUntil && p.soldOutUntil > now ? p.soldOutUntil.toISOString() : null,
    portionsLeft: p.portionsLeft
  }
}

/** Grupos de modificadores por producto, con sus opciones activas */
export async function loadModifierTree(ctx: TenantCtx, productIds?: string[]) {
  const links = await ctx.tx
    .select()
    .from(productModifierGroups)
    .where(productIds ? inArray(productModifierGroups.productId, productIds) : undefined)
    .orderBy(asc(productModifierGroups.sort))
  const groupIds = [...new Set(links.map((l) => l.groupId))]
  const groups = groupIds.length
    ? await ctx.tx.select().from(modifierGroups).where(and(inArray(modifierGroups.id, groupIds), eq(modifierGroups.active, true)))
    : []
  const mods = groupIds.length
    ? await ctx.tx
        .select()
        .from(modifiers)
        .where(and(inArray(modifiers.groupId, groupIds), eq(modifiers.active, true)))
        .orderBy(asc(modifiers.sort))
    : []
  const groupView = new Map(
    groups.map((g) => [
      g.id,
      {
        id: g.id,
        name: g.name,
        minSelect: g.minSelect,
        maxSelect: g.maxSelect,
        modifiers: mods.filter((m) => m.groupId === g.id).map((m) => ({ id: m.id, name: m.name, priceDelta: m.priceDelta }))
      }
    ])
  )
  const byProduct = new Map<string, NonNullable<ReturnType<typeof groupView.get>>[]>()
  for (const l of links) {
    const g = groupView.get(l.groupId)
    if (!g) continue
    byProduct.set(l.productId, [...(byProduct.get(l.productId) ?? []), g])
  }
  return byProduct
}

/** Notas rápidas que aplican a cada producto: globales, de su categoría y propias, en ese orden */
export async function loadQuickNotes(ctx: TenantCtx, prods: Pick<ProductRow, 'id' | 'categoryId'>[]) {
  const notes = await ctx.tx.select().from(quickNotes).where(eq(quickNotes.active, true)).orderBy(asc(quickNotes.sort), asc(quickNotes.text))
  const rank = { global: 0, category: 1, product: 2 } as const
  const map = new Map<string, { id: string; text: string; scope: 'global' | 'category' | 'product' }[]>()
  for (const p of prods) {
    map.set(
      p.id,
      notes
        .filter((n) => n.scope === 'global' || (n.scope === 'category' && n.categoryId === p.categoryId) || (n.scope === 'product' && n.productId === p.id))
        .sort((a, b) => rank[a.scope] - rank[b.scope] || a.sort - b.sort)
        .map((n) => ({ id: n.id, text: n.text, scope: n.scope }))
    )
  }
  return map
}

/** Avisos legales de la carta pública (mismos en la carta de mesa y en la pública) */
export function publicLegal(tipsEnabled: boolean, demoMode: boolean) {
  return {
    tips: tipsEnabled
      ? 'La propina es voluntaria y se entrega a quienes te atienden. Puedes aceptarla, modificarla o rechazarla. Para quejas: Superintendencia de Industria y Comercio.'
      : null,
    prices: 'Precios en pesos colombianos con impuesto al consumo (INC 8 %) incluido.',
    // Ley 124 de 1994: va donde se ofrezcan bebidas embriagantes
    alcohol: 'Prohíbese el expendio de bebidas embriagantes a menores de edad. El exceso de alcohol es perjudicial para la salud.',
    // En la demo comercial los precios no son del local: son sugeridos de mercado
    samplePrices: demoMode ? 'Precios de ejemplo para esta demostración: la carta real la confirma el local.' : null
  }
}

export async function getMenu(ctx: TenantCtx, opts: { publicView: boolean }) {
  const now = new Date()
  const tenant = await loadTenant(ctx)
  const cats = await ctx.tx.select().from(categories).where(eq(categories.active, true)).orderBy(asc(categories.sort))
  const prods = await ctx.tx
    .select()
    .from(products)
    .where(eq(products.isAvailable, true))
    .orderBy(asc(products.sort), asc(products.name))
  const tree = await loadModifierTree(ctx)
  const notesByProduct = opts.publicView ? new Map() : await loadQuickNotes(ctx, prods)
  const stationRows = opts.publicView ? [] : await ctx.tx.select().from(stations).where(eq(stations.active, true)).orderBy(asc(stations.sort))

  const productView = (p: ProductRow) => {
    const a = availability(p, now)
    const base = {
      id: p.id,
      categoryId: p.categoryId,
      name: p.name,
      description: p.description,
      allergens: p.allergens,
      price: p.price,
      imageUrl: p.imageUrl,
      thumbUrl: thumbUrl(p.imageUrl),
      isDaily: p.isDaily,
      sort: p.sort,
      available: a.available,
      unavailableReason: a.unavailableReason,
      portionsLeft: a.portionsLeft,
      modifierGroups: tree.get(p.id) ?? []
    }
    if (opts.publicView) return base
    return {
      ...base,
      quickNotes: notesByProduct.get(p.id) ?? [],
      taxCode: p.taxCode,
      stationId: p.stationId,
      sku: p.sku,
      soldOutUntil: a.soldOutUntil
    }
  }

  const s = tenant.settings
  return {
    tenant: opts.publicView
      ? { name: s.brand.name, brand: s.brand, tipsEnabled: tipsActive(s) }
      : { id: tenant.id, name: s.brand.name, brand: s.brand, tipsEnabled: s.tipsEnabled, timezone: s.timezone },
    ...(opts.publicView ? {} : { stations: stationRows.map((st) => ({ id: st.id, name: st.name })) }),
    categories: cats.map((c) => ({
      id: c.id,
      name: c.name,
      sort: c.sort,
      products: prods.filter((p) => p.categoryId === c.id).map(productView)
    })),
    generatedAt: now.toISOString()
  }
}

async function lockProduct(ctx: TenantCtx, productId: string) {
  const [p] = await ctx.tx.select().from(products).where(eq(products.id, productId)).for('update')
  if (!p) throw notFound('Producto')
  return p
}

function emitAvailability(ctx: TenantCtx, rows: ProductRow[]) {
  ctx.emit({
    type: 'product.availability_changed',
    channels: [CH.menu, CH.waiter, 'kitchen'],
    payload: {
      products: rows.map((p) => ({ id: p.id, ...availability(p) }))
    }
  })
}

/** Agotado manual: dura hasta medianoche local y se reinicia solo */
export async function markSoldOut(ctx: TenantCtx, productId: string) {
  await lockProduct(ctx, productId)
  const settings = await loadSettings(ctx)
  const [row] = await ctx.tx
    .update(products)
    .set({ soldOutUntil: nextLocalMidnight(new Date(), settings.timezone), updatedAt: new Date() })
    .where(eq(products.id, productId))
    .returning()
  emitAvailability(ctx, [row!])
  return { id: row!.id, ...availability(row!) }
}

/**
 * Reponer: quita el agotado manual. `portions` fija el contador (null = sin
 * contador); si se omite y el contador estaba en 0, se quita el contador.
 */
export async function restock(ctx: TenantCtx, productId: string, portions?: number | null) {
  const p = await lockProduct(ctx, productId)
  let portionsLeft = p.portionsLeft
  if (portions !== undefined) portionsLeft = portions
  else if (portionsLeft !== null && portionsLeft <= 0) portionsLeft = null
  const [row] = await ctx.tx
    .update(products)
    .set({ soldOutUntil: null, portionsLeft, updatedAt: new Date() })
    .where(eq(products.id, productId))
    .returning()
  emitAvailability(ctx, [row!])
  return { id: row!.id, ...availability(row!) }
}

export async function setPortions(ctx: TenantCtx, productId: string, portions: number | null) {
  if (portions !== null && (portions < 0 || !Number.isInteger(portions))) {
    throw badRequest('invalid_portions', 'Las porciones deben ser un entero >= 0 o null')
  }
  await lockProduct(ctx, productId)
  const [row] = await ctx.tx
    .update(products)
    .set({ portionsLeft: portions, updatedAt: new Date() })
    .where(eq(products.id, productId))
    .returning()
  emitAvailability(ctx, [row!])
  return { id: row!.id, ...availability(row!) }
}

export { emitAvailability }
