import type { TenantModules } from '../types'

/**
 * Fórmulas de precio de Otra Ronda (puras: las usan el servidor y el asistente de /plataforma para
 * mostrar el precio de lista en vivo). El acceso a la lista de precios vigente vive en
 * server/domain/platform/pricing.ts.
 */
export const PRICE_ITEMS = ['base', 'qrOrdering', 'cashier', 'all', 'installation'] as const
export type PriceItem = (typeof PRICE_ITEMS)[number]
export type Prices = Record<PriceItem, number>

/**
 * Precios de lista vigentes desde el 2026-11-04 (COP por local y por mes, IVA incluido; `installation` es pago único).
 * Los muestra la landing de Otra Ronda (app/pages/index.vue). La lista que cobra el panel vive en la tabla
 * `platform.price_list`, y es la que manda: si cambia, cambia también esta (ver _producto/PLANES.md).
 */
export const LIST_PRICES: Prices = { base: 99_000, qrOrdering: 29_000, cashier: 39_000, all: 149_000, installation: 800_000 }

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

type PlanModules = Pick<TenantModules, 'cashier' | 'qrOrdering'>

/** publicMenu va incluido en la base, por eso no cuenta para el plan */
export function planOf(modules: PlanModules): Plan {
  if (modules.cashier && modules.qrOrdering) return 'todo'
  if (modules.qrOrdering) return 'comandas_qr'
  if (modules.cashier) return 'comandas_caja'
  return 'comandas'
}

/** Mensualidad de lista: «todo» tiene su propio precio (es más barato que sumar las partes) */
export function listMonthly(modules: PlanModules, prices: Prices): number {
  if (modules.cashier && modules.qrOrdering) return prices.all
  return prices.base + (modules.qrOrdering ? prices.qrOrdering : 0) + (modules.cashier ? prices.cashier : 0)
}

/**
 * Mensualidad real de la cuenta: demo no paga. Un acuerdo (price_override) es el precio final ya negociado,
 * así que la segunda sede (-20 % a la centena) solo descuenta sobre la lista, nunca encima del acuerdo.
 */
export function monthlyFor(account: PricedAccount, modules: PlanModules, prices: Prices): number {
  if (account.kind === 'demo') return 0
  if (account.priceOverride != null) return account.priceOverride
  const list = listMonthly(modules, prices)
  return account.secondSite ? Math.round((list * 0.8) / 100) * 100 : list
}

/** Lo que se cobra en un periodo: el anual son 10 mensualidades y cubre 12 meses */
export function chargeAmount(account: { billingCycle: 'monthly' | 'annual' }, monthly: number): number {
  return account.billingCycle === 'annual' ? monthly * 10 : monthly
}
