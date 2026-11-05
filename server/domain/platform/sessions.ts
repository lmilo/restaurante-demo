import { createHash, randomBytes } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { usePlatformDb, type Db, type Tx } from '../../db/client'
import { platformSessions, platformUsers } from '../../db/schema'

// Sesión de servidor: el navegador solo guarda un token aleatorio; en BD va su sha256, así que un volcado
// de la tabla no sirve para entrar. El tope absoluto no se alarga nunca (ni al rotar el token tras el 2FA).

export const SESSION_MAX_MS = 8 * 60 * 60_000
export const SESSION_IDLE_MS = 30 * 60_000
/** `last_seen_at` se toca como mucho una vez por minuto: leer la sesión no debe ser una escritura por petición */
export const TOUCH_EVERY_MS = 60_000

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const newToken = () => randomBytes(32).toString('base64url')

export interface SessionMeta {
  ip?: string | null
  ua?: string | null
}

export type PlatformUser = typeof platformUsers.$inferSelect
export type PlatformSession = typeof platformSessions.$inferSelect
export interface SessionCtx {
  session: PlatformSession
  user: PlatformUser
}

export async function createSession(userId: string, meta: SessionMeta = {}, now = new Date(), db: Db | Tx = usePlatformDb()) {
  return insertSession(db, { userId, meta, now, expiresAt: new Date(now.getTime() + SESSION_MAX_MS), mfaAt: null })
}

async function insertSession(db: Db | Tx, s: { userId: string; meta: SessionMeta; now: Date; expiresAt: Date; mfaAt: Date | null; uaHash?: string | null }) {
  const token = newToken()
  const [row] = await db
    .insert(platformSessions)
    .values({
      userId: s.userId,
      tokenHash: hash(token),
      mfaAt: s.mfaAt,
      lastSeenAt: s.now,
      expiresAt: s.expiresAt,
      ip: s.meta.ip ?? null,
      uaHash: s.uaHash ?? (s.meta.ua ? hash(s.meta.ua) : null)
    })
    .returning({ id: platformSessions.id })
  return { token, sessionId: row!.id }
}

/** null si no existe, está revocada, vencida (tope absoluto), inactiva o el usuario está desactivado */
export async function readSession(token: string, now = new Date(), db: Db | Tx = usePlatformDb()): Promise<SessionCtx | null> {
  if (!token || token.length > 128) return null
  const [row] = await db
    .select({ session: platformSessions, user: platformUsers })
    .from(platformSessions)
    .innerJoin(platformUsers, eq(platformUsers.id, platformSessions.userId))
    .where(eq(platformSessions.tokenHash, hash(token)))
  if (!row) return null
  const { session, user } = row
  if (session.revokedAt || !user.active) return null
  if (session.expiresAt.getTime() <= now.getTime()) return null
  if (now.getTime() - session.lastSeenAt.getTime() > SESSION_IDLE_MS) return null
  if (now.getTime() - session.lastSeenAt.getTime() >= TOUCH_EVERY_MS) {
    await db.update(platformSessions).set({ lastSeenAt: now }).where(eq(platformSessions.id, session.id))
    session.lastSeenAt = now
  }
  return { session, user }
}

/** Revoca la sesión y crea otra con `mfa_at`: el token anterior (el de antes del 2FA) deja de servir. Devuelve el token nuevo. */
export async function markMfaTx(tx: Tx, sessionId: string, now = new Date()): Promise<string> {
  const [old] = await tx
    .update(platformSessions)
    .set({ revokedAt: now })
    .where(and(eq(platformSessions.id, sessionId), isNull(platformSessions.revokedAt)))
    .returning()
  if (!old) throw new Error('La sesión ya no existe')
  const { token } = await insertSession(tx, {
    userId: old.userId,
    meta: { ip: old.ip },
    uaHash: old.uaHash,
    now,
    expiresAt: old.expiresAt,
    mfaAt: now
  })
  return token
}

export const markMfa = (sessionId: string, now = new Date()) => usePlatformDb().transaction((tx) => markMfaTx(tx, sessionId, now))

export async function revokeSession(sessionId: string, now = new Date(), db: Db | Tx = usePlatformDb()) {
  await db
    .update(platformSessions)
    .set({ revokedAt: now })
    .where(and(eq(platformSessions.id, sessionId), isNull(platformSessions.revokedAt)))
}

export async function revokeAllForUser(userId: string, now = new Date(), db: Db | Tx = usePlatformDb()) {
  await db
    .update(platformSessions)
    .set({ revokedAt: now })
    .where(and(eq(platformSessions.userId, userId), isNull(platformSessions.revokedAt)))
}
