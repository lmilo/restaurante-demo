import bcrypt from 'bcryptjs'
import { and, asc, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import type { Role } from '../../shared/types'
import { useDb, type Db, type Tx } from '../db/client'
import { deviceEnrollCodes, devices, loginThrottle, users } from '../db/schema'
import { withTenant } from '../db/tenant'
import { DomainError } from './errors'

export interface SessionUser {
  id: string
  tenantId: string
  name: string
  role: Role
}

/** Resuelve el tenant por slug antes de tener sesión (función SECURITY DEFINER, solo devuelve el id) */
export async function resolveTenantId(slug: string, db: Db = useDb()): Promise<string | null> {
  const rows = await db.execute<{ id: string | null }>(sql`select app_resolve_tenant(${slug}) as id`)
  return rows[0]?.id ?? null
}

/** Tenant al que pertenece un aparato vigente, por el sha256 de su token (función SECURITY DEFINER, previa al login) */
export async function resolveDeviceTenant(tokenHash: string, db: Db = useDb()): Promise<{ tenantId: string; slug: string } | null> {
  const rows = await db.execute<{ tenant_id: string; slug: string }>(sql`select * from app_resolve_device(${tokenHash})`)
  const r = rows[0]
  return r ? { tenantId: r.tenant_id, slug: r.slug } : null
}

export async function resolveQr(token: string, db: Db = useDb()) {
  const rows = await db.execute<{ tenant_id: string; table_id: string }>(sql`select * from app_resolve_qr(${token})`)
  const r = rows[0]
  return r ? { tenantId: r.tenant_id, tableId: r.table_id } : null
}

export async function listStaff(tenantId: string, db?: Db) {
  return withTenant(
    tenantId,
    async ({ tx }) =>
      (await tx.select().from(users).where(eq(users.active, true)).orderBy(asc(users.name))).map((u) => ({
        id: u.id,
        name: u.name,
        role: u.role
      })),
    { db }
  )
}

// ---------------------------------------------------------------- freno de intentos
//
// El freno vive en Postgres (sobrevive reinicios y se comparte entre instancias), por
// tenant y por sujeto. Tras `free` fallos cada fallo nuevo bloquea baseMs, 2·baseMs…
// hasta maxMs. Sujetos:
// - `user:<id>:dev:<deviceId>`: PIN de una persona en un aparato autorizado. Un error de
//   dedo de un compañero no deja a nadie fuera mucho rato (30 s → tope 5 min), y nadie
//   bloquea a una mesera desde otro aparato. El admin lo limpia (unlockUser).
// - `user:<id>`: aprobaciones de supervisor sin aparato (misma escalera corta).
// - `ip:<dirección>`: tope por IP para quien rota usuarios.
// - `enroll:<dirección>`: códigos de autorización de dispositivo (1 M de combinaciones).
// No hay bloqueo global del tenant: un atacante podría dejar sin login a todo el restaurante.

export interface ThrottlePolicy {
  free: number
  decayMs: number
  baseMs: number
  maxMs: number
}
export type ThrottleScope = 'user_device' | 'ip' | 'enroll'

const MAX_LOCK_MS = 60 * 60_000
export const POLICY: Record<ThrottleScope, ThrottlePolicy> = {
  user_device: { free: 5, decayMs: 24 * 60 * 60_000, baseMs: 30_000, maxMs: 5 * 60_000 },
  // La IP del restaurante la comparte todo el personal: margen para sus errores
  ip: { free: 30, decayMs: 60 * 60_000, baseMs: 60_000, maxMs: MAX_LOCK_MS },
  enroll: { free: 10, decayMs: 60 * 60_000, baseMs: 60_000, maxMs: MAX_LOCK_MS }
}

const scopeOf = (subject: string): ThrottleScope =>
  subject.startsWith('ip:') ? 'ip' : subject.startsWith('enroll:') ? 'enroll' : 'user_device'

export function lockMsFor(fails: number, free: number, baseMs = 60_000, maxMs = MAX_LOCK_MS): number {
  if (fails < free) return 0
  return Math.min(2 ** (fails - free) * baseMs, maxMs)
}

/** Llave del freno de PIN: por persona y aparato; sin aparato (aprobaciones), por persona */
export const pinSubject = (userId: string, deviceId?: string | null) => (deviceId ? `user:${userId}:dev:${deviceId}` : `user:${userId}`)

type ThrottleRow = typeof loginThrottle.$inferSelect
export interface ThrottleState {
  rows: { row: ThrottleRow; policy: ThrottlePolicy; scope: ThrottleScope; fails: number }[]
  locked: { retryAfterSeconds: number; scope: ThrottleScope } | null
}

/**
 * Bloquea (FOR UPDATE) las filas del freno de estos sujetos y dice si alguno está frenado.
 * Orden fijo de bloqueo (alfabético) para que dos intentos concurrentes no se interbloqueen.
 */
export async function lockThrottle(tx: Tx, tenantId: string, subjects: string[], now = new Date()): Promise<ThrottleState> {
  const sorted = [...subjects].sort()
  await tx
    .insert(loginThrottle)
    .values(sorted.map((subject) => ({ tenantId, subject })))
    .onConflictDoNothing()
  const found = await tx.select().from(loginThrottle).where(inArray(loginThrottle.subject, sorted)).orderBy(asc(loginThrottle.subject)).for('update')
  const rows = found.map((row) => {
    const scope = scopeOf(row.subject)
    const policy = POLICY[scope]
    const stale = !row.lastFailAt || now.getTime() - row.lastFailAt.getTime() > policy.decayMs
    return { row, policy, scope, fails: stale ? 0 : row.fails }
  })
  let locked: ThrottleState['locked'] = null
  for (const r of rows) {
    const until = r.row.lockedUntil?.getTime() ?? 0
    if (until > now.getTime() && (!locked || until - now.getTime() > locked.retryAfterSeconds * 1000)) {
      locked = { retryAfterSeconds: Math.ceil((until - now.getTime()) / 1000), scope: r.scope }
    }
  }
  return { rows, locked }
}

/** Suma un fallo a cada sujeto y devuelve cuántos intentos quedan antes del próximo bloqueo */
export async function recordThrottleFailure(tx: Tx, state: ThrottleState, now = new Date()): Promise<number> {
  let attemptsLeft = Number.POSITIVE_INFINITY
  for (const s of state.rows) {
    const fails = s.fails + 1
    const lockMs = lockMsFor(fails, s.policy.free, s.policy.baseMs, s.policy.maxMs)
    attemptsLeft = Math.min(attemptsLeft, Math.max(0, s.policy.free - fails))
    await tx
      .update(loginThrottle)
      .set({ fails, lastFailAt: now, lockedUntil: lockMs ? new Date(now.getTime() + lockMs) : null })
      .where(eq(loginThrottle.subject, s.row.subject))
  }
  return attemptsLeft
}

export async function clearThrottle(tx: Tx, subjects: string[]) {
  await tx.update(loginThrottle).set({ fails: 0, lockedUntil: null, lastFailAt: null }).where(inArray(loginThrottle.subject, subjects))
}

export const tooManyAttempts = (locked: NonNullable<ThrottleState['locked']>) =>
  new DomainError(
    429,
    'too_many_attempts',
    locked.scope === 'user_device'
      ? 'Demasiados intentos en este dispositivo. Espera o pide al admin que lo desbloquee.'
      : 'Demasiados intentos. Espera antes de volver a probar.',
    { ...locked }
  )

/** Desbloqueo del admin: limpia el freno de PIN de esa persona en todos los aparatos */
export async function unlockUser(tx: Tx, userId: string): Promise<number> {
  const deleted = await tx
    .delete(loginThrottle)
    .where(or(eq(loginThrottle.subject, `user:${userId}`), sql`starts_with(${loginThrottle.subject}, ${`user:${userId}:`})`))
    .returning({ subject: loginThrottle.subject })
  return deleted.length
}

// ---------------------------------------------------------------- PIN

// Hash de relleno: un userId inexistente o inactivo tarda lo mismo que un PIN errado
const DUMMY_HASH = bcrypt.hashSync('dummy-pin-0000', 10)

export interface PinAttempt {
  tenantId: string
  userId: string
  pin: string
  /** IP real del cliente (ver server/utils/clientIp.ts) */
  ip: string
  /** Aparato autorizado desde el que se intenta: el freno por persona es por (persona, aparato) */
  deviceId?: string
  /** Solo acepta usuarios con estos roles (aprobaciones de supervisor) */
  roles?: Role[]
}

export interface LoginAttempt extends Omit<PinAttempt, 'roles'> {
  deviceId: string
  /** Sesión que queda como la única viva del aparato (devices.session_id) */
  sessionId: string
}

export interface VerifiedUser extends SessionUser {
  sessionVersion: number
}

type AttemptResult = { ok: true; user: VerifiedUser } | { ok: false; error: DomainError }

/**
 * Verifica un PIN contra un único usuario dentro del freno. Corre en su propia
 * transacción y devuelve el error en vez de lanzarlo dentro: así el fallo queda
 * contado aunque la petición termine en 401.
 */
export async function verifyPin(input: PinAttempt, db?: Db): Promise<VerifiedUser> {
  const result = await withTenant(input.tenantId, ({ tx }) => attemptPin(tx, input), { db })
  if (!result.ok) throw result.error
  return result.user
}

/**
 * Login por PIN desde un aparato autorizado: el teclado manda a quién pertenece (userId).
 * Al acertar, en la misma transacción, la sesión nueva pasa a ser la única del aparato.
 */
export async function loginWithPin(input: LoginAttempt, db?: Db): Promise<VerifiedUser> {
  const result = await withTenant(
    input.tenantId,
    async ({ tx }): Promise<AttemptResult> => {
      const r = await attemptPin(tx, input)
      if (!r.ok) return r
      const started = await tx
        .update(devices)
        .set({ sessionId: input.sessionId, lastSeenAt: new Date() })
        .where(and(eq(devices.id, input.deviceId), isNull(devices.revokedAt)))
        .returning({ id: devices.id })
      if (!started.length) return { ok: false, error: deviceNotEnrolled() }
      return r
    },
    { db }
  )
  if (!result.ok) throw result.error
  return result.user
}

/** `tenant`: restaurante en el que hay que autorizar este navegador (la UI muestra el enrolamiento con él) */
export const deviceNotEnrolled = (tenant?: string) =>
  new DomainError(403, 'device_not_enrolled', 'Este dispositivo no está autorizado. Pide al administrador un código de autorización.', tenant ? { tenant } : undefined)

async function attemptPin(tx: Tx, input: PinAttempt): Promise<AttemptResult> {
  const now = new Date()
  const subjects = [`ip:${input.ip}`, pinSubject(input.userId, input.deviceId)]
  const throttle = await lockThrottle(tx, input.tenantId, subjects, now)
  if (throttle.locked) return { ok: false, error: tooManyAttempts(throttle.locked) }

  const [user] = await tx.select().from(users).where(and(eq(users.id, input.userId), eq(users.active, true)))
  const eligible = user && (!input.roles || input.roles.includes(user.role))
  const match = await bcrypt.compare(input.pin, eligible ? user.pinHash : DUMMY_HASH)

  if (match && eligible) {
    await clearThrottle(tx, subjects)
    return { ok: true, user: { id: user.id, tenantId: user.tenantId, name: user.name, role: user.role, sessionVersion: user.sessionVersion } }
  }

  const attemptsLeft = await recordThrottleFailure(tx, throttle, now)
  // attemptsLeft deja que la UI diga "Te quedan 3 intentos" sin adivinar el contador
  return { ok: false, error: new DomainError(401, 'invalid_pin', 'PIN incorrecto', { attemptsLeft }) }
}

/** Purga filas del freno sin fallos recientes y códigos de autorización vencidos (intervalo de mantenimiento) */
export async function purgeLoginThrottle(tx: Tx) {
  await tx.delete(loginThrottle).where(sql`coalesce(${loginThrottle.lastFailAt}, 'epoch'::timestamptz) < now() - interval '1 day' and coalesce(${loginThrottle.lockedUntil}, 'epoch'::timestamptz) < now()`)
  await tx.delete(deviceEnrollCodes).where(and(isNull(deviceEnrollCodes.deviceId), sql`${deviceEnrollCodes.expiresAt} < now() - interval '1 day'`))
}
