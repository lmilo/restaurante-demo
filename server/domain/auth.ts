import bcrypt from 'bcryptjs'
import { asc, eq, sql } from 'drizzle-orm'
import type { Role } from '../../shared/types'
import { useDb, type Db } from '../db/client'
import { users } from '../db/schema'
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

// Freno simple contra fuerza bruta: un PIN de 4 dígitos son solo 10.000 combinaciones
const failures = new Map<string, { count: number; until: number }>()
const MAX_FAILS = 5
const LOCK_MS = 60_000

export function checkLock(key: string) {
  const f = failures.get(key)
  if (f && f.until > Date.now()) {
    throw new DomainError(429, 'too_many_attempts', 'Demasiados intentos. Espera un minuto.', {
      retryAfterSeconds: Math.ceil((f.until - Date.now()) / 1000)
    })
  }
}

/** Registra un fallo y devuelve cuántos intentos quedan antes del bloqueo (0 = recién bloqueado) */
function registerFailure(key: string): number {
  const f = failures.get(key) ?? { count: 0, until: 0 }
  f.count += 1
  const left = MAX_FAILS - f.count
  if (f.count >= MAX_FAILS) {
    f.until = Date.now() + LOCK_MS
    f.count = 0
  }
  failures.set(key, f)
  return left
}

/** Login por PIN. Con userId compara solo ese usuario; sin él busca el PIN entre los activos. */
export async function loginWithPin(
  input: { tenantId: string; pin: string; userId?: string },
  throttleKey: string,
  db?: Db
): Promise<SessionUser> {
  checkLock(throttleKey)
  // attemptsLeft deja que la UI diga "Te quedan 3 intentos" sin adivinar el contador
  const invalid = (attemptsLeft: number) => new DomainError(401, 'invalid_pin', 'PIN incorrecto', { attemptsLeft })
  const user = await withTenant(
    input.tenantId,
    async ({ tx }) => {
      const candidates = await tx.select().from(users).where(eq(users.active, true))
      const pool = input.userId ? candidates.filter((u) => u.id === input.userId) : candidates
      for (const u of pool) if (await bcrypt.compare(input.pin, u.pinHash)) return u
      return null
    },
    { db }
  )
  if (!user) {
    throw invalid(registerFailure(throttleKey))
  }
  failures.delete(throttleKey)
  return { id: user.id, tenantId: user.tenantId, name: user.name, role: user.role }
}
