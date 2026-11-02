import { endDeviceSession } from '../../domain/devices'
import { withTenant } from '../../db/tenant'

/**
 * Cierra la sesión de verdad: además de borrar la cookie, suelta devices.session_id,
 * así una copia de la cookie deja de servir (la sesión valida su sid contra el aparato).
 */
export default defineEventHandler(async (event) => {
  const session = await getUserSession(event)
  const { d, sid } = session.secure ?? {}
  if (session.user && d && sid) {
    await withTenant(session.user.tenantId, ({ tx }) => endDeviceSession(tx, d, sid))
  }
  await clearUserSession(event)
  return { ok: true }
})
