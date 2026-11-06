import { eq, sql } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { platformCharges } from '../../db/schema'
import { badRequest, notFound } from '../errors'
import { audit } from './audit'
import { tenantOverviewRows } from './overview'
import { chargeAmount, currentPrices, monthlyFor, priceDateKey } from './pricing'

export const PAYMENT_METHODS = ['breb', 'transferencia', 'efectivo', 'otro'] as const
export type ChargeMethod = (typeof PAYMENT_METHODS)[number]

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/

export function assertMonth(month: string) {
  if (!MONTH_RE.test(month)) throw badRequest('invalid_month', 'El mes debe ser AAAA-MM')
}

/** Último día del mes `months - 1` meses después de `month` ('2026-11', 1 → '2026-11-30') */
function periodEnd(month: string, months: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m - 1 + months, 0)).toISOString().slice(0, 10)
}

interface PlannedCharge {
  tenant: { id: string; slug: string; name: string; status: string }
  periodStart: string
  periodEnd: string
  amountExpected: number
  dueDate: string
}

const dueDateOf = (month: string, cutDay: number | null) => `${month}-${String(cutDay ?? 5).padStart(2, '0')}`

/**
 * Lo que se cobraría en el mes y aún no tiene cobro, calculado con los precios, módulos y corte de hoy. Es la única
 * fuente de verdad de «qué se cobra»: la vista previa (GET) la lee y `ensureCharges` la inserta, así no se desvían.
 */
async function planCharges(db: Db, month: string, now: Date, onlyTenantId?: string): Promise<PlannedCharge[]> {
  assertMonth(month)
  const start = `${month}-01`
  const monthEnd = periodEnd(month, 1)
  const [tenants, prices] = await Promise.all([tenantOverviewRows(db), currentPrices(db, now)])
  const planned: PlannedCharge[] = []
  for (const t of tenants) {
    if (onlyTenantId && t.id !== onlyTenantId) continue
    if (!t.kind || t.kind === 'demo' || t.status === 'suspended') continue
    // Meses gratis: sin fecha de inicio (aún no se activa) no se cobra; con ella, desde el mes del primer corte.
    // Se compara por mes porque los periodos empiezan el día 1 y el corte cae dentro del mes.
    if (!t.billing_starts_on || month < t.billing_starts_on.slice(0, 7)) continue
    // Un bar que nació después del mes no debe nada de ese mes
    if (priceDateKey(new Date(t.created_at)) > monthEnd) continue
    const [covered] = (await db.execute(sql`
      select 1 as x from platform.charges
      where tenant_id = ${t.id} and period_start <= ${start}::date and period_end >= ${start}::date limit 1`)) as unknown as unknown[]
    if (covered) continue
    const cycle = t.billing_cycle ?? 'monthly'
    const monthly = monthlyFor({ kind: t.kind, priceOverride: t.price_override, secondSite: t.second_site ?? false }, t.modules, prices)
    const amountExpected = chargeAmount({ billingCycle: cycle }, monthly)
    // Precio pactado en 0 (cortesía): no hay nada que cobrar, así que no se crea un cobro «sin pagar» de $0
    if (amountExpected <= 0) continue
    planned.push({
      tenant: { id: t.id, slug: t.slug, name: t.name, status: t.status },
      periodStart: start,
      periodEnd: periodEnd(month, cycle === 'annual' ? 12 : 1),
      amountExpected,
      dueDate: dueDateOf(month, t.cut_day)
    })
  }
  return planned
}

/** Vista previa de un mes: no escribe nada. Lo que sale aquí es lo que `generateCharges` congelaría ahora mismo */
export async function previewCharges(db: Db, month: string, now = new Date()): Promise<PlannedCharge[]> {
  return planCharges(db, month, now)
}

/**
 * Inserta los cobros que faltan del mes. Idempotente y seguro en paralelo: la unicidad (tenant, period_start)
 * + ON CONFLICT DO NOTHING hace que dos llamadas concurrentes no dupliquen. El monto y el vencimiento quedan
 * CONGELADOS con los precios, módulos y corte vigentes al generar: cambiar el plan o el corte después no
 * reescribe lo ya cobrado. Un cobro (mensual o anual) que ya cubra el mes evita crear otro, aunque haya cambiado el ciclo.
 * Sin tope de mes: los endpoints deben pasar por `generateCharges`.
 */
export async function ensureCharges(db: Db, month: string, now = new Date(), onlyTenantId?: string): Promise<number> {
  let created = 0
  for (const p of await planCharges(db, month, now, onlyTenantId)) {
    const rows = await db
      .insert(platformCharges)
      .values({ tenantId: p.tenant.id, periodStart: p.periodStart, periodEnd: p.periodEnd, amountExpected: p.amountExpected, dueDate: p.dueDate })
      .onConflictDoNothing({ target: [platformCharges.tenantId, platformCharges.periodStart] })
      .returning({ id: platformCharges.id })
    created += rows.length
  }
  return created
}

/** Meses que se pueden generar, en hora de Bogotá: el actual y el anterior */
export function generableMonths(now = new Date()): string[] {
  const cur = priceDateKey(now).slice(0, 7)
  const [y, m] = cur.split('-').map(Number) as [number, number]
  const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7)
  return [prev, cur]
}

/** Acción explícita del proveedor: crea y congela los cobros del mes (de todos los bares, o de uno con `tenantId`). Idempotente; deja rastro si creó alguno */
export async function generateCharges(db: Db, month: string, actorId: string | null, now = new Date(), opts: { tenantId?: string } = {}): Promise<{ month: string; created: number }> {
  assertMonth(month)
  const allowed = generableMonths(now)
  if (!allowed.includes(month)) {
    throw badRequest('month_not_generable', `Solo puedes generar los cobros del mes actual (${allowed[1]}) o del anterior (${allowed[0]}).`)
  }
  const created = await ensureCharges(db, month, now, opts.tenantId)
  if (created > 0) await audit(db, { actorId, tenantId: opts.tenantId ?? null, action: 'charges.generated', detail: { month, created } })
  return { month, created }
}

export interface ChargeView {
  id: string
  tenant: { id: string; slug: string; name: string; status: string }
  periodStart: string
  periodEnd: string
  amountExpected: number
  amountPaid: number | null
  paidAt: string | null
  method: string | null
  reference: string | null
  notes: string | null
  paid: boolean
  /** Día de corte dentro del mes de period_start */
  dueDate: string
  /** Sin pago completo, pasado el corte y el bar sigue «active»: la UI ofrece pasarlo a «Debe». Solo sugiere. */
  suggestPastDue: boolean
}

/** Cobros que cubren el mes (un anual aparece en sus 12 meses) */
export async function listCharges(db: Db, month: string, now = new Date()): Promise<ChargeView[]> {
  assertMonth(month)
  const start = `${month}-01`
  const rows = (await db.execute(sql`
    select c.id, c.period_start::text as period_start, c.due_date::text as due_date, c.period_end::text as period_end, c.amount_expected, c.amount_paid,
           c.paid_at::text as paid_at, c.method, c.reference, c.notes, o.id as tenant_id, o.slug, o.name, o.status, o.cut_day
    from platform.charges c join platform_tenant_overview() o on o.id = c.tenant_id
    where c.period_start <= ${start}::date and c.period_end >= ${start}::date
    order by o.slug, c.period_start`)) as unknown as Record<string, any>[]
  const today = priceDateKey(now)
  return rows.map((r) => {
    const expected = Number(r.amount_expected)
    const paidAmount = r.amount_paid === null ? null : Number(r.amount_paid)
    // Un cobro de $0 (heredado de antes de que no se generaran) no debe quedar «sin pagar» para siempre
    const paid = expected === 0 || (paidAmount !== null && paidAmount >= expected)
    // Congelado al generar; las filas sin fecha caen al corte vigente
    const dueDate = r.due_date ?? dueDateOf(String(r.period_start).slice(0, 7), r.cut_day)
    return {
      id: r.id,
      tenant: { id: r.tenant_id, slug: r.slug, name: r.name, status: r.status },
      periodStart: r.period_start,
      periodEnd: r.period_end,
      amountExpected: expected,
      amountPaid: paidAmount,
      paidAt: r.paid_at,
      method: r.method,
      reference: r.reference,
      notes: r.notes,
      paid,
      dueDate,
      suggestPastDue: !paid && today > dueDate && r.status === 'active'
    }
  })
}

export interface FreeBar {
  slug: string
  name: string
  /** Primer corte que se cobra ('YYYY-MM-DD') */
  billingStartsOn: string
}

/** Bares activados que en ese mes aún no cobran (meses gratis): el panel los muestra aparte, no son cobros */
export async function listFreeBars(db: Db, month: string): Promise<FreeBar[]> {
  assertMonth(month)
  const rows = await tenantOverviewRows(db)
  return rows
    .filter((t) => t.kind && t.kind !== 'demo' && t.status !== 'suspended' && t.billing_starts_on && month < t.billing_starts_on.slice(0, 7) && month >= priceDateKey(new Date(t.created_at)).slice(0, 7))
    .map((t) => ({ slug: t.slug, name: t.name, billingStartsOn: t.billing_starts_on! }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

export interface PaymentInput {
  amountPaid: number
  paidAt: string
  method: ChargeMethod
  reference?: string | null
  notes?: string | null
}

/** Anota el pago. No toca el estado del bar: pasarlo a «Debe» o «Al día» es una decisión aparte (setStatus) */
export async function recordPayment(db: Db, chargeId: string, input: PaymentInput, actorId: string | null) {
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(platformCharges).where(eq(platformCharges.id, chargeId)).for('update')
    const [row] = await tx
      .update(platformCharges)
      .set({
        amountPaid: input.amountPaid,
        paidAt: input.paidAt,
        method: input.method,
        reference: input.reference ?? null,
        notes: input.notes ?? null,
        updatedAt: new Date()
      })
      .where(eq(platformCharges.id, chargeId))
      .returning()
    if (!row) throw notFound('Cobro')
    await audit(tx, {
      actorId,
      tenantId: row.tenantId,
      action: 'charge.updated',
      detail: {
        chargeId,
        periodStart: row.periodStart,
        amountPaid: input.amountPaid,
        method: input.method,
        // Valor anterior y nuevo: editar un pago no debe borrar el rastro de lo que había
        changes: Object.fromEntries(
          (['amountPaid', 'paidAt', 'method', 'reference'] as const)
            .map((k) => [k, { from: before?.[k] ?? null, to: row[k] ?? null }] as const)
            // JSON para comparar fechas por valor y no por referencia
            .filter(([, v]) => JSON.stringify(v.from) !== JSON.stringify(v.to))
        )
      }
    })
    return row
  })
}
