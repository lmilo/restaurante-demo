import { desc, eq } from 'drizzle-orm'
import type { Db, Tx } from '../../db/client'
import { platformAuditLog } from '../../db/schema'
import { platformTenantId } from './scope'

export type PlatformAction =
  | 'platform.login'
  | 'platform.2fa_enrolled'
  | 'platform.recovery_code_used'
  | 'platform.user_created'
  | 'platform.2fa_reset'
  | 'platform.user_disabled'
  | 'platform.user_enabled'
  | 'tenant.created'
  | 'tenant.activation_regenerated'
  | 'tenant.modules_changed'
  | 'tenant.status_changed'
  | 'account.updated'
  | 'charge.updated'
  | 'charges.generated'
  | 'price.added'
  | 'support.enroll_code'
  | 'support.device_revoked'
  | 'support.pin_reset'
  | 'support.user_unlocked'

export interface AuditEntry {
  actorId: string | null
  tenantId?: string | null
  action: PlatformAction
  /** NUNCA contraseñas, PINs, tokens, secretos ni códigos: el rastro lo leen personas */
  detail?: Record<string, unknown>
}

export async function audit(db: Db | Tx, e: AuditEntry) {
  await db.insert(platformAuditLog).values({ actorId: e.actorId, tenantId: e.tenantId ?? null, action: e.action, detail: e.detail ?? {} })
}

/** Rastro más reciente primero; `tenant` (slug) filtra a un bar */
export async function listAudit(db: Db, opts: { tenant?: string; limit: number }) {
  const rows = await db
    .select({ id: platformAuditLog.id, at: platformAuditLog.at, actorId: platformAuditLog.actorId, tenantId: platformAuditLog.tenantId, action: platformAuditLog.action, detail: platformAuditLog.detail })
    .from(platformAuditLog)
    .where(opts.tenant ? eq(platformAuditLog.tenantId, await platformTenantId(opts.tenant)) : undefined)
    .orderBy(desc(platformAuditLog.at), desc(platformAuditLog.id))
    .limit(opts.limit)
  return rows.map((r) => ({ ...r, at: r.at.toISOString() }))
}
