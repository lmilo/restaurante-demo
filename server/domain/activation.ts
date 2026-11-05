import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { and, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { billingStart } from '../../shared/utils/pricing'
import { useDb, type Db, type Tx } from '../db/client'
import { devices, tenantActivations, tenants, users } from '../db/schema'
import { withTenant } from '../db/tenant'
import { createDevice, sha256 } from './devices'
import { DomainError } from './errors'

/** El token son 32 bytes en base64url: 43 caracteres. Cualquier otra cosa ni se consulta en la BD. */
export const ACTIVATION_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/

export const activationInput = z.object({
  ownerName: z.string().trim().min(2, 'Escribe tu nombre (mínimo 2 letras)').max(60),
  pin: z.string().regex(/^\d{4}$/, 'El PIN debe tener 4 dígitos'),
  deviceName: z.string().trim().min(1, 'Ponle un nombre a este dispositivo').max(40)
})
export type ActivationInput = z.infer<typeof activationInput>

/** Mismo error para enlace inexistente, usado, revocado o vencido: no se revela cuál */
export const activationInvalid = () => new DomainError(410, 'activation_invalid', 'Este enlace ya se usó o venció. Pide uno nuevo a Otra Ronda.')

async function resolveActivation(token: string, db: Db) {
  if (!ACTIVATION_TOKEN_RE.test(token)) throw activationInvalid()
  const rows = await db.execute<{ tenant_id: string; slug: string }>(sql`select * from app_resolve_activation(${sha256(token)})`)
  const r = rows[0]
  if (!r) throw activationInvalid()
  return { tenantId: r.tenant_id, slug: r.slug }
}

/** Qué bar activa este enlace (para mostrar «Bienvenido a …» antes de pedir el PIN) */
export async function peekActivation(token: string, db: Db = useDb()) {
  const { tenantId, slug } = await resolveActivation(token, db)
  return withTenant(
    tenantId,
    async ({ tx }) => {
      const [row] = await tx
        .select({ expiresAt: tenantActivations.expiresAt, tenantName: tenants.name })
        .from(tenantActivations)
        .innerJoin(tenants, eq(tenants.id, tenantActivations.tenantId))
        .where(eq(tenantActivations.tokenHash, sha256(token)))
      if (!row) throw activationInvalid()
      return { tenantId, slug, tenantName: row.tenantName, expiresAt: row.expiresAt.toISOString() }
    },
    { db }
  )
}

/**
 * Fija cuándo empieza el cobro: primer corte tras los meses gratis contados desde hoy (Bogotá). restaurante_app
 * no ve `platform.*`: lo hace con dos funciones SECURITY DEFINER que solo tocan la cuenta del tenant fijado,
 * y solo si billing_starts_on sigue en NULL (si el proveedor ya pactó una fecha, se respeta).
 */
async function startBilling(tx: Tx, now: Date) {
  const [acc] = await tx.execute<{ free_months: number; cut_day: number; billing_starts_on: string | null }>(sql`select * from app_account_billing()`)
  if (!acc || acc.billing_starts_on) return
  await tx.execute(sql`select app_set_billing_start(${billingStart(now, acc.free_months, acc.cut_day)}::date)`)
}

/**
 * Canjea el enlace: crea el admin y el aparato y marca el enlace como usado, en una sola transacción.
 * La fila se bloquea (FOR UPDATE): con dos canjes a la vez el segundo espera, ve `used_at` y recibe 410.
 */
export async function consumeActivation(token: string, input: ActivationInput, meta: { now?: Date; db?: Db } = {}) {
  const db = meta.db ?? useDb()
  const now = meta.now ?? new Date()
  const { tenantId, slug } = await resolveActivation(token, db)
  const hash = sha256(token)
  // bcrypt fuera de la transacción: no retiene el bloqueo de la fila mientras calcula
  const pinHash = await bcrypt.hash(input.pin, 10)
  return withTenant(
    tenantId,
    async ({ tx }) => {
      const [row] = await tx.select().from(tenantActivations).where(eq(tenantActivations.tokenHash, hash)).for('update')
      if (!row || row.usedAt || row.revokedAt || row.expiresAt <= now) throw activationInvalid()
      const [admin] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.active, true), eq(users.role, 'admin')))
        .limit(1)
      if (admin) throw activationInvalid()

      const [user] = await tx
        .insert(users)
        .values({ tenantId, name: input.ownerName, role: 'admin', pinHash })
        .returning({ id: users.id, tenantId: users.tenantId, name: users.name, role: users.role, sessionVersion: users.sessionVersion })
      const { device, token: deviceToken } = await createDevice(tx, { tenantId, name: input.deviceName, createdBy: user!.id, now })
      const sid = randomUUID()
      await tx.update(devices).set({ sessionId: sid }).where(eq(devices.id, device.id))
      await tx.update(tenantActivations).set({ usedAt: now }).where(eq(tenantActivations.id, row.id))
      await startBilling(tx, now)
      const { sessionVersion, ...sessionUser } = user!
      return { tenantId, slug, user: sessionUser, sessionVersion, device, deviceToken, sid }
    },
    { db }
  )
}
