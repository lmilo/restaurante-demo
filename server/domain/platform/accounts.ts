import { eq, sql } from 'drizzle-orm'
import { billingStart } from '../../../shared/utils/pricing'
import type { Db, Tx } from '../../db/client'
import { platformAccounts, tenantActivations, tenants } from '../../db/schema'
import { withTenant } from '../../db/tenant'
import { badRequest } from '../errors'
import { audit } from './audit'
import { priceDateKey } from './pricing'

export type AccountRow = typeof platformAccounts.$inferSelect

export interface AccountPatch {
  kind?: 'pago' | 'fundador' | 'demo'
  priceOverride?: number | null
  billingCycle?: 'monthly' | 'annual'
  secondSite?: boolean
  installationFee?: number | null
  installationPaidAt?: string | null
  cutDay?: number
  freeMonths?: number
  billingStartsOn?: string | null
  contactName?: string | null
  contactPhone?: string | null
  notes?: string | null
}

const AUDITED_FIELDS = ['kind', 'priceOverride', 'billingCycle', 'secondSite', 'installationFee', 'installationPaidAt', 'cutDay', 'freeMonths', 'billingStartsOn'] as const

export async function getAccount(db: Db | Tx, tenantId: string): Promise<AccountRow | null> {
  const [row] = await db.select().from(platformAccounts).where(eq(platformAccounts.tenantId, tenantId))
  return row ?? null
}

/**
 * Día (Bogotá) en que el bar se activó: el último canje del enlace. Los bares anteriores al enlace no tienen canje
 * y caen a su fecha de alta, el mismo proxy que usó la migración 0013. Null si no hay ninguno de los dos.
 */
export async function activationDate(db: Db, tenantId: string): Promise<string | null> {
  const at = await withTenant(
    tenantId,
    async ({ tx }) => {
      const [a] = await tx.select({ at: sql<string | null>`max(${tenantActivations.usedAt})` }).from(tenantActivations)
      if (a?.at) return new Date(a.at)
      const [t] = await tx.select({ at: tenants.createdAt }).from(tenants).where(eq(tenants.id, tenantId))
      return t?.at ?? null
    },
    { db }
  )
  return at ? priceDateKey(at) : null
}

/** Crea la cuenta con los defaults de la tabla si no existe; solo toca las llaves presentes en el parche */
export async function upsertAccount(db: Db, tenantId: string, patch: AccountPatch, actorId: string | null): Promise<AccountRow> {
  const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as AccountPatch
  if (Object.keys(defined).length === 0) throw badRequest('empty_patch', 'No hay cambios para guardar')
  // El bar ya está activado cuando tiene fecha de cobro (se fija al canjear el enlace)
  const current = await getAccount(db, tenantId)
  if (defined.billingStartsOn === null && current?.billingStartsOn) {
    // Sin fecha el bar activado queda fuera de los cobros y de «En meses gratis»: invisible. Se mueve, no se borra.
    throw badRequest('billing_start_required', 'Un bar activado necesita fecha de cobro: cámbiala por otra, no la dejes vacía')
  }
  // Cambiar los meses gratis de un bar activado recalcula «cobra desde» desde su activación. Si el mismo parche
  // trae la fecha, manda la explícita; y editarla a mano después también (no se vuelve a recalcular salvo que cambien los meses).
  if (defined.freeMonths !== undefined && defined.billingStartsOn === undefined && current?.billingStartsOn && defined.freeMonths !== current.freeMonths) {
    const activated = await activationDate(db, tenantId)
    if (activated) defined.billingStartsOn = billingStart(activated, defined.freeMonths, defined.cutDay ?? current.cutDay)
  }
  return db.transaction(async (tx) => {
    const before = await getAccount(tx, tenantId)
    const [row] = await tx
      .insert(platformAccounts)
      .values({ tenantId, ...defined })
      .onConflictDoUpdate({ target: platformAccounts.tenantId, set: { ...defined, updatedAt: new Date() } })
      .returning()
    // Contacto y notas son datos personales: solo van sus nombres. Los campos de cobro llevan valor anterior y nuevo
    const changes = Object.fromEntries(
      AUDITED_FIELDS.filter((k) => k in defined).map((k) => [k, { from: before?.[k] ?? null, to: row![k] ?? null }])
    )
    await audit(tx, { actorId, tenantId, action: 'account.updated', detail: { fields: Object.keys(defined), changes } })
    return row!
  })
}

/** Semilla: no audita ni pisa lo que el proveedor ya editó */
export async function seedAccount(db: Db, tenantId: string, values: AccountPatch) {
  await db.insert(platformAccounts).values({ tenantId, ...values }).onConflictDoNothing()
}
