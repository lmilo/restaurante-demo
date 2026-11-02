import { eq } from 'drizzle-orm'
import type { Role } from '../../shared/types'
import type { Tx } from '../db/client'
import { counters, devices, users } from '../db/schema'
import { touchDevice } from './devices'
import { DomainError } from './errors'

/** Lo que trae la cookie de sesión (o el token de marco) más el hash de la cookie `device` de la petición */
export interface SessionClaims {
  userId: string
  role: Role
  /** users.session_version con el que se emitió la sesión (sesiones viejas sin v = 1) */
  sessionVersion: number
  /** Solo en sesiones de marco de /demo */
  demoEpoch?: number
  frame: boolean
  /** Aparato y sesión (devices.session_id) con que se inició */
  deviceId?: string
  sid?: string
  /** sha256 de la cookie `device` que llegó en esta petición */
  deviceHash: string | null
}

export const sessionRevoked = () =>
  new DomainError(401, 'session_revoked', 'Tu sesión ya no es válida. Vuelve a entrar con tu PIN.')
export const deviceRevoked = () =>
  new DomainError(401, 'device_revoked', 'Este dispositivo ya no está autorizado. Pide al administrador un código nuevo.')

const NIL_UUID = '00000000-0000-0000-0000-000000000000'

/**
 * La sesión es una cookie sellada: sin esta consulta un usuario desactivado o con
 * otro rol seguiría operando hasta que venza. Una sola lectura por PK (usuario + su
 * aparato) en la transacción que ya abre el handler. Fuera de /demo la sesión vale solo:
 * - si el aparato sigue autorizado (revocado → 401 device_revoked),
 * - si llega con la cookie `device` de ese aparato (una copia de la cookie de sesión
 *   en otro navegador no sirve) y
 * - si su sid sigue siendo devices.session_id (el logout o un login nuevo en el aparato lo cambian).
 * Los marcos de /demo no tienen aparato: los acotan la época de demo y su vida de 2 h.
 */
export async function assertSessionCurrent(tx: Tx, auth: SessionClaims) {
  if (!auth.frame && (!auth.deviceId || !auth.sid)) throw sessionRevoked()
  const [u] = await tx
    .select({
      active: users.active,
      role: users.role,
      v: users.sessionVersion,
      deviceId: devices.id,
      tokenHash: devices.tokenHash,
      sessionId: devices.sessionId,
      revokedAt: devices.revokedAt,
      lastSeenAt: devices.lastSeenAt
    })
    .from(users)
    .leftJoin(devices, eq(devices.id, auth.frame ? NIL_UUID : auth.deviceId!))
    .where(eq(users.id, auth.userId))
  if (!u || !u.active || u.role !== auth.role || u.v !== auth.sessionVersion) throw sessionRevoked()
  if (auth.frame) {
    const [c] = await tx.select({ value: counters.value }).from(counters).where(eq(counters.name, 'demo_epoch'))
    if ((c?.value ?? 0) !== auth.demoEpoch) {
      throw new DomainError(401, 'invalid_demo_frame', 'El enlace del modo presentación venció. Recarga /demo.')
    }
    return
  }
  if (!u.deviceId || u.revokedAt) throw deviceRevoked()
  if (u.tokenHash !== auth.deviceHash || u.sessionId !== auth.sid) throw sessionRevoked()
  await touchDevice(tx, { id: u.deviceId, lastSeenAt: u.lastSeenAt })
}
