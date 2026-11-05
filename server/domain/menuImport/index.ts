import { asc, eq } from 'drizzle-orm'
import { categories, products, stations } from '../../db/schema'
import type { TenantCtx } from '../../db/tenant'
import { CH } from '../channels'
import { assertNoNegativeLine } from '../admin'
import { DomainError } from '../errors'
import type { ImportRow, TaxCode } from './csv'

export interface ImportOptions {
  updateExisting?: boolean
}

export type RowStatus = 'new' | 'update' | 'skip_duplicate' | 'error'

export interface RowPlan {
  line: number
  status: RowStatus
  errors: string[]
  name: string
  category: string
}

export interface ImportPlan {
  rows: RowPlan[]
  counts: { new: number; update: number; skipDuplicate: number; error: number }
  /** Categorías que no existen y se crearían, en orden de aparición */
  newCategories: string[]
  hasErrors: boolean
}

export interface ImportResult {
  created: number
  updated: number
  skipped: number
  categoriesCreated: number
}

interface Insert {
  row: ImportRow
  stationId: string
  categoryKey: string
}
interface Update {
  id: string
  patch: Partial<{ price: number; taxCode: TaxCode; description: string; stationId: string }>
}

/** Misma clave que los índices únicos (`lower(btrim(name))`): así lo que aquí es duplicado, lo es en la base */
const key = (name: string) => name.trim().toLowerCase()

/**
 * Cruza las filas con lo que ya hay en el bar (solo lectura). RLS limita cada consulta al tenant:
 * un bar nunca ve ni toca productos de otro.
 */
async function build(ctx: TenantCtx, rows: ImportRow[], opts: ImportOptions) {
  const [cats, stats, prods] = await Promise.all([
    ctx.tx.select().from(categories),
    ctx.tx.select().from(stations).orderBy(asc(stations.sort), asc(stations.name)),
    ctx.tx.select().from(products)
  ])
  const catByKey = new Map(cats.map((c) => [key(c.name), c]))
  const stationByKey = new Map(stats.map((s) => [key(s.name), s]))
  const firstActive = stats.find((s) => s.active)
  const prodByKey = new Map(prods.map((p) => [key(p.name), p]))

  const seen = new Map<string, number>()
  const newCategories = new Map<string, string>()
  const plans: RowPlan[] = []
  const inserts: Insert[] = []
  const updates: Update[] = []
  let skipped = 0

  for (const row of rows) {
    const errors = [...row.errors]
    const nameKey = key(row.name)
    const catKey = key(row.category)

    if (row.name) {
      const first = seen.get(nameKey)
      if (first !== undefined) errors.push(`«${row.name}» ya aparece en la línea ${first}. Deja una sola fila por producto.`)
      else seen.set(nameKey, row.line)
    }

    const cat = row.category ? catByKey.get(catKey) : undefined
    if (cat && !cat.active) errors.push(`La categoría «${cat.name}» está desactivada. Actívala en Admin › Carta antes de importar.`)

    // Estación: la de la fila, si no la de la categoría, si no la primera activa
    let stationId: string | null = null
    if (row.station) {
      const st = stationByKey.get(key(row.station))
      if (!st) errors.push(`La estación «${row.station}» no existe. Escríbela como aparece en Admin › Estaciones.`)
      else if (!st.active) errors.push(`La estación «${st.name}» está inactiva.`)
      else stationId = st.id
    } else {
      const catStation = cat?.defaultStationId ? stats.find((s) => s.id === cat.defaultStationId && s.active) : undefined
      stationId = catStation?.id ?? firstActive?.id ?? null
      if (!stationId) errors.push('El bar no tiene ninguna estación activa.')
    }

    const existing = row.name ? prodByKey.get(nameKey) : undefined
    let status: RowStatus
    if (errors.length) status = 'error'
    else if (existing) {
      // Solo se pisa lo que el archivo trae: una columna vacía no borra lo que ya hay
      const patch: Update['patch'] = {}
      if (opts.updateExisting) {
        if (row.price !== null && row.price !== existing.price) patch.price = row.price
        if (row.taxCode && row.taxCode !== existing.taxCode) patch.taxCode = row.taxCode
        if (row.description && row.description !== existing.description) patch.description = row.description
        if (row.station && stationId !== existing.stationId) patch.stationId = stationId!
      }
      if (Object.keys(patch).length) {
        updates.push({ id: existing.id, patch })
        status = 'update'
      } else {
        status = 'skip_duplicate'
        skipped++
      }
    } else {
      status = 'new'
      if (!cat && !newCategories.has(catKey)) newCategories.set(catKey, row.category)
      inserts.push({ row, stationId: stationId!, categoryKey: catKey })
    }
    plans.push({ line: row.line, status, errors, name: row.name, category: row.category })
  }

  const count = (s: RowStatus) => plans.filter((p) => p.status === s).length
  const plan: ImportPlan = {
    rows: plans,
    counts: { new: count('new'), update: count('update'), skipDuplicate: count('skip_duplicate'), error: count('error') },
    newCategories: [...newCategories.values()],
    hasErrors: count('error') > 0
  }
  return { plan, inserts, updates, skipped, catByKey, newCategories, lastCatSort: Math.max(0, ...cats.map((c) => c.sort)) }
}

/** Vista previa: no escribe nada */
export async function planImport(ctx: TenantCtx, rows: ImportRow[], opts: ImportOptions = {}): Promise<ImportPlan> {
  return (await build(ctx, rows, opts)).plan
}

/**
 * Aplica la importación dentro de la transacción del handler. Vuelve a planificar (no se fía del plan
 * que vio el cliente) y, si algo falla, no se escribe nada. Emite UN solo `menu.updated`.
 */
export async function applyImport(ctx: TenantCtx, rows: ImportRow[], opts: ImportOptions = {}): Promise<ImportResult> {
  const { plan, inserts, updates, skipped, catByKey, newCategories, lastCatSort } = await build(ctx, rows, opts)
  if (plan.hasErrors) {
    throw new DomainError(400, 'import_has_errors', `Hay ${plan.counts.error} fila(s) con errores. Corrígelas en el archivo y súbelo otra vez.`, { plan })
  }

  const categoryIds = new Map([...catByKey].map(([k, c]) => [k, c.id]))
  if (newCategories.size) {
    const created = await ctx.tx
      .insert(categories)
      .values([...newCategories].map(([, name], i) => ({ tenantId: ctx.tenantId, name, sort: lastCatSort + 1 + i })))
      .returning({ id: categories.id, name: categories.name })
    for (const c of created) categoryIds.set(key(c.name), c.id)
  }

  if (inserts.length) {
    await ctx.tx.insert(products).values(
      inserts.map(({ row, stationId, categoryKey }) => ({
        tenantId: ctx.tenantId,
        categoryId: categoryIds.get(categoryKey)!,
        name: row.name,
        description: row.description,
        price: row.price!,
        // Sin columna de impuesto se respeta el default del esquema (INC8)
        ...(row.taxCode ? { taxCode: row.taxCode } : {}),
        stationId,
        sku: row.sku
      }))
    )
  }

  for (const u of updates) await ctx.tx.update(products).set({ ...u.patch, updatedAt: new Date() }).where(eq(products.id, u.id))
  // Bajar un precio puede dejar una línea en negativo con modificadores de descuento (igual que updateProduct)
  const repriced = updates.filter((u) => u.patch.price !== undefined).map((u) => u.id)
  if (repriced.length) await assertNoNegativeLine(ctx, repriced)

  if (inserts.length || updates.length || newCategories.size) {
    ctx.emit({
      type: 'menu.updated',
      channels: [CH.menu, CH.waiter, 'kitchen'],
      payload: { entity: 'import', created: inserts.length, updated: updates.length }
    })
  }
  return { created: inserts.length, updated: updates.length, skipped, categoriesCreated: newCategories.size }
}
