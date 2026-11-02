import bcrypt from 'bcryptjs'
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import type { Role } from '../../shared/types'
import { useDb, type Db, type Tx } from '../db/client'
import { loginThrottle, users } from '../db/schema'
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

// ---------------------------------------------------------------- freno de PIN
//
// Un PIN de 4 dígitos son 10.000 combinaciones: el freno vive en Postgres (sobrevive
// reinicios y se comparte entre instancias) y se llavea por usuario y por IP dentro
// del tenant. Tras `free` fallos cada fallo nuevo bloquea 1, 2, 4… minutos (tope 60).
// No hay bloqueo global del tenant: un atacante podría dejar sin login a todo el
// restaurante; el freno por usuario ya acota el ataque porque el login exige userId.

interface ThrottlePolicy {
  free: number
  decayMs: number
}
const POLICY: Record<'user' | 'ip', ThrottlePolicy> = {
  user: { free: 5, decayMs: 24 * 60 * 60_000 },
  // La IP del restaurante la comparte todo el personal: margen para sus errores
  ip: { free: 30, decayMs: 60 * 60_000 }
}
const MAX_LOCK_MS = 60 * 60_000

export function lockMsFor(fails: number, free: number): number {
  if (fails < free) return 0
  return Math.min(2 ** (fails - free) * 60_000, MAX_LOCK_MS)
}

// Hash de relleno: un userId inexistente o inactivo tarda lo mismo que un PIN errado
const DUMMY_HASH = bcrypt.hashSync('dummy-pin-0000', 10)

export interface PinAttempt {
  tenantId: string
  userId: string
  pin: string
  /** IP real del cliente (ver server/utils/clientIp.ts) */
  ip: string
  /** Solo acepta usuarios con estos roles (aprobaciones de supervisor) */
  roles?: Role[]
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

/** Login por PIN: el teclado manda siempre a quién pertenece (userId) */
export const loginWithPin = (input: Omit<PinAttempt, 'roles'>, db?: Db) => verifyPin(input, db)

async function attemptPin(tx: Tx, input: PinAttempt): Promise<AttemptResult> {
  const now = new Date()
  // Orden fijo de bloqueo (ip: < user:) para que dos logins concurrentes no se interbloqueen
  const subjects = [`ip:${input.ip}`, `user:${input.userId}`] as const
  await tx
    .insert(loginThrottle)
    .values(subjects.map((subject) => ({ tenantId: input.tenantId, subject })))
    .onConflictDoNothing()
  const rows = await tx
    .select()
    .from(loginThrottle)
    .where(inArray(loginThrottle.subject, [...subjects]))
    .orderBy(asc(loginThrottle.subject))
    .for('update')

  const state = rows.map((r) => {
    const policy = POLICY[r.subject.startsWith('ip:') ? 'ip' : 'user']
    const stale = !r.lastFailAt || now.getTime() - r.lastFailAt.getTime() > policy.decayMs
    return { row: r, policy, fails: stale ? 0 : r.fails }
  })

  const lockedUntil = Math.max(0, ...state.map((s) => s.row.lockedUntil?.getTime() ?? 0))
  if (lockedUntil > now.getTime()) {
    const retryAfterSeconds = Math.ceil((lockedUntil - now.getTime()) / 1000)
    return { ok: false, error: new DomainError(429, 'too_many_attempts', 'Demasiados intentos. Espera antes de volver a probar.', { retryAfterSeconds }) }
  }

  const [user] = await tx.select().from(users).where(and(eq(users.id, input.userId), eq(users.active, true)))
  const eligible = user && (!input.roles || input.roles.includes(user.role))
  const match = await bcrypt.compare(input.pin, eligible ? user.pinHash : DUMMY_HASH)

  if (match && eligible) {
    await tx
      .update(loginThrottle)
      .set({ fails: 0, lockedUntil: null, lastFailAt: null })
      .where(inArray(loginThrottle.subject, [...subjects]))
    return { ok: true, user: { id: user.id, tenantId: user.tenantId, name: user.name, role: user.role, sessionVersion: user.sessionVersion } }
  }

  let attemptsLeft = Number.POSITIVE_INFINITY
  for (const s of state) {
    const fails = s.fails + 1
    const lockMs = lockMsFor(fails, s.policy.free)
    attemptsLeft = Math.min(attemptsLeft, Math.max(0, s.policy.free - fails))
    await tx
      .update(loginThrottle)
      .set({ fails, lastFailAt: now, lockedUntil: lockMs ? new Date(now.getTime() + lockMs) : null })
      .where(eq(loginThrottle.subject, s.row.subject))
  }
  // attemptsLeft deja que la UI diga "Te quedan 3 intentos" sin adivinar el contador
  return { ok: false, error: new DomainError(401, 'invalid_pin', 'PIN incorrecto', { attemptsLeft }) }
}

/** Purga filas del freno sin fallos recientes (las llama el intervalo de mantenimiento) */
export async function purgeLoginThrottle(tx: Tx) {
  await tx.delete(loginThrottle).where(sql`coalesce(${loginThrottle.lastFailAt}, 'epoch'::timestamptz) < now() - interval '1 day' and coalesce(${loginThrottle.lockedUntil}, 'epoch'::timestamptz) < now()`)
}
