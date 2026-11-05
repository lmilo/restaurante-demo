import { sql } from 'drizzle-orm'
import type { TenantModules } from '../../../shared/types'
import type { Db, Tx } from '../../db/client'
import { localDateKey } from '../time'

export const PRICE_ITEMS = ['base', 'qrOrdering', 'cashier', 'all', 'installation'] as const
export type PriceItem = (typeof PRICE_ITEMS)[number]
export type Prices = Record<PriceItem, number>

export type Plan = 'comandas' | 'comandas_qr' | 'comandas_caja' | 'todo'
export const PLAN_LABEL: Record<Plan, string> = {
  comandas: 'Comandas',
  comandas_qr: 'Comandas + QR',
  comandas_caja: 'Comandas + Caja',
  todo: 'Todo'
}

export type AccountKind = 'pago' | 'fundador' | 'demo'
export interface PricedAccount {
  kind: AccountKind
  priceOverride: number | null
  secondSite: boolean
}

/** Los precios se fijan por fecha de Bogotá: es la fecha con la que se acuerdan con el cliente */
const PRICE_TZ = 'America/Bogota'
export const priceDateKey = (d: Date) => localDateKey(d, PRICE_TZ)

/** Precio vigente de cada ítem: la fila más reciente con effective_from <= at */
export async function currentPrices(db: Db | Tx, at: Date): Promise<Prices> {
  const rows = (await db.execute(sql`
    select distinct on (item) item, amount
    from platform.price_list
    where effective_from <= ${priceDateKey(at)}::date
    order by item, effective_from desc`)) as unknown as { item: PriceItem; amount: number }[]
  const prices = Object.fromEntries(PRICE_ITEMS.map((i) => [i, 0])) as Prices
  for (const r of rows) prices[r.item] = Number(r.amount)
  return prices
}

/** publicMenu va incluido en la base, por eso no cuenta para el plan */
export function planOf(modules: Pick<TenantModules, 'cashier' | 'qrOrdering'>): Plan {
  if (modules.cashier && modules.qrOrdering) return 'todo'
  if (modules.qrOrdering) return 'comandas_qr'
  if (modules.cashier) return 'comandas_caja'
  return 'comandas'
}

/** Mensualidad de lista: «todo» tiene su propio precio (es más barato que sumar las partes) */
export function listMonthly(modules: Pick<TenantModules, 'cashier' | 'qrOrdering'>, prices: Prices): number {
  if (modules.cashier && modules.qrOrdering) return prices.all
  return prices.base + (modules.qrOrdering ? prices.qrOrdering : 0) + (modules.cashier ? prices.cashier : 0)
}

/**
 * Mensualidad real de la cuenta: demo no paga. Un acuerdo (price_override) es el precio final ya negociado,
 * así que la segunda sede (-20 % a la centena) solo descuenta sobre la lista, nunca encima del acuerdo.
 */
export function monthlyFor(account: PricedAccount, modules: Pick<TenantModules, 'cashier' | 'qrOrdering'>, prices: Prices): number {
  if (account.kind === 'demo') return 0
  if (account.priceOverride != null) return account.priceOverride
  const list = listMonthly(modules, prices)
  return account.secondSite ? Math.round((list * 0.8) / 100) * 100 : list
}

/** Lo que se cobra en un periodo: el anual son 10 mensualidades y cubre 12 meses */
export function chargeAmount(account: { billingCycle: 'monthly' | 'annual' }, monthly: number): number {
  return account.billingCycle === 'annual' ? monthly * 10 : monthly
}
