import { desc, eq, sql } from 'drizzle-orm'
import type { TenantModules } from '../../../shared/types'
import type { Db } from '../../db/client'
import { platformAuditLog, platformCharges } from '../../db/schema'
import { notFound } from '../errors'
import { activationDate, getAccount } from './accounts'
import { currentPrices, defaultFreeMonths, isFreePeriod, listMonthly, monthlyFor, planOf, PLAN_LABEL, priceDateKey, type AccountKind, type Prices } from './pricing'

export interface OverviewRow {
  id: string
  slug: string
  name: string
  status: string
  created_at: Date | string
  modules: TenantModules
  devices_active: number
  last_activity: Date | string | null
  orders_7d: number
  has_admin: boolean
  activation_pending: boolean
  kind: AccountKind | null
  price_override: number | null
  billing_cycle: 'monthly' | 'annual' | null
  second_site: boolean | null
  cut_day: number | null
  free_months: number | null
  billing_starts_on: string | null
}

const iso = (d: Date | string | null) => (d === null ? null : new Date(d).toISOString())

/** Única vía para leer varios bares a la vez: la función de agregados (solo conteos, sin filas de negocio) */
export async function tenantOverviewRows(db: Db): Promise<OverviewRow[]> {
  return (await db.execute(sql`select * from platform_tenant_overview()`)) as unknown as OverviewRow[]
}

function present(r: OverviewRow, prices: Prices, now: Date) {
  const kind: AccountKind = r.kind ?? 'pago'
  const account = { kind, priceOverride: r.price_override, secondSite: r.second_site ?? false }
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    status: r.status,
    // «demo» es una cuenta, no un estado de cobro: la UI lo pinta aparte de Al día / Debe / Pausado
    displayStatus: kind === 'demo' ? 'demo' : r.status,
    createdAt: iso(r.created_at),
    modules: r.modules,
    plan: planOf(r.modules),
    planLabel: PLAN_LABEL[planOf(r.modules)],
    listMonthly: listMonthly(r.modules, prices),
    monthly: monthlyFor(account, r.modules, prices),
    devicesActive: r.devices_active,
    lastActivity: iso(r.last_activity),
    orders7d: r.orders_7d,
    hasAdmin: r.has_admin,
    activationPending: r.activation_pending,
    hasAccount: r.kind !== null,
    kind,
    priceOverride: r.price_override,
    billingCycle: r.billing_cycle ?? 'monthly',
    secondSite: r.second_site ?? false,
    cutDay: r.cut_day ?? 5,
    freeMonths: r.free_months ?? defaultFreeMonths(kind),
    billingStartsOn: r.billing_starts_on,
    // Con admin, cuenta de pago y fecha de cobro en el futuro: «Gratis hasta …» (sin fecha = aún no activado)
    freePeriod: kind !== 'demo' && isFreePeriod(r.billing_starts_on, priceDateKey(now))
  }
}

export async function listTenants(db: Db, now = new Date()) {
  const [rows, prices] = await Promise.all([tenantOverviewRows(db), currentPrices(db, now)])
  return rows.map((r) => present(r, prices, now))
}

export async function tenantDetail(db: Db, slug: string, now = new Date()) {
  const [rows, prices] = await Promise.all([tenantOverviewRows(db), currentPrices(db, now)])
  const row = rows.find((r) => r.slug === slug)
  if (!row) throw notFound('Restaurante')
  const monthStart = `${priceDateKey(now).slice(0, 7)}-01`
  const [account, activatedOn, audit, charge] = await Promise.all([
    getAccount(db, row.id),
    activationDate(db, row.id),
    db.select().from(platformAuditLog).where(eq(platformAuditLog.tenantId, row.id)).orderBy(desc(platformAuditLog.at)).limit(20),
    db
      .select()
      .from(platformCharges)
      .where(sql`${platformCharges.tenantId} = ${row.id} and ${platformCharges.periodStart} <= ${monthStart}::date and ${platformCharges.periodEnd} >= ${monthStart}::date`)
      .limit(1)
  ])
  return {
    ...present(row, prices, now),
    account,
    // La UI recalcula «cobra desde» con esta fecha antes de guardar un cambio de meses gratis
    activatedOn,
    prices,
    audit: audit.map((a) => ({ id: a.id, at: a.at.toISOString(), actorId: a.actorId, action: a.action, detail: a.detail })),
    currentCharge: charge[0] ?? null
  }
}
