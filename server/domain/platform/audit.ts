import type { Db, Tx } from '../../db/client'
import { platformAuditLog } from '../../db/schema'

export type PlatformAction =
  | 'platform.login'
  | 'platform.2fa_enrolled'
  | 'platform.recovery_code_used'
  | 'platform.user_created'
  | 'platform.2fa_reset'
  | 'platform.user_disabled'
  | 'platform.user_enabled'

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
