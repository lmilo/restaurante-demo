import { eq } from 'drizzle-orm'
import type { Db, Tx } from '../../db/client'
import { platformAccounts } from '../../db/schema'
import { badRequest } from '../errors'
import { audit } from './audit'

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

/** Crea la cuenta con los defaults de la tabla si no existe; solo toca las llaves presentes en el parche */
export async function upsertAccount(db: Db, tenantId: string, patch: AccountPatch, actorId: string | null): Promise<AccountRow> {
  const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as AccountPatch
  if (Object.keys(defined).length === 0) throw badRequest('empty_patch', 'No hay cambios para guardar')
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
