import { createHash, randomBytes, randomInt } from 'node:crypto'
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm'
import type { Db, Tx } from '../db/client'
import { deviceEnrollCodes, devices, tenants, users } from '../db/schema'
import { withTenant, type TenantCtx } from '../db/tenant'
import { clearThrottle, lockThrottle, recordThrottleFailure, tooManyAttempts } from './auth'
import { DomainError, conflict, notFound } from './errors'

/**
 * Dispositivos autorizados (docs/API.md §2).
 *
 * Solo un aparato con la cookie `device` ve el teclado de PIN y puede iniciar sesión.
 * Se autoriza con un código de 6 dígitos de un solo uso que emite un admin (o el script
 * `pnpm device:code` en el primer arranque). En BD van los sha256 del token y del código.
 */

export const ENROLL_CODE_TTL_MS = 10 * 60_000
/** last_seen_at se escribe como mucho cada 5 min: no una escritura por petición */
export const LAST_SEEN_EVERY_MS = 5 * 60_000

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')
export const newDeviceToken = () => randomBytes(32).toString('base64url')
export const newEnrollCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0')
/** El slug va en la URL para que el QR autorice el aparato en el restaurante correcto, no en el de por defecto */
export const enrollUrl = (code: string, tenantSlug: string) => `/autorizar?code=${code}&tenant=${encodeURIComponent(tenantSlug)}`

export type DeviceRow = typeof devices.$inferSelect

export interface EnrollCode {
  id: string
  code: string
  url: string
  expiresAt: string
}

/** Crea un código de un solo uso. Evita repetir uno vigente del mismo tenant. */
export async function createEnrollCode(ctx: TenantCtx, input: { name: string; createdBy: string | null }, now = new Date()): Promise<EnrollCode> {
  const { tx, tenantId } = ctx
  const [tenant] = await tx.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, tenantId))
  for (let i = 0; i < 10; i++) {
    const code = newEnrollCode()
    const codeHash = sha256(code)
    const [clash] = await tx
      .select({ id: deviceEnrollCodes.id })
      .from(deviceEnrollCodes)
      .where(and(eq(deviceEnrollCodes.codeHash, codeHash), isNull(deviceEnrollCodes.usedAt), gt(deviceEnrollCodes.expiresAt, now)))
    if (clash) continue
    const [row] = await tx
      .insert(deviceEnrollCodes)
      .values({ tenantId, codeHash, name: input.name, createdBy: input.createdBy, createdAt: now, expiresAt: new Date(now.getTime() + ENROLL_CODE_TTL_MS) })
      .returning()
    return { id: row!.id, code, url: enrollUrl(code, tenant!.slug), expiresAt: row!.expiresAt.toISOString() }
  }
  throw new DomainError(503, 'enroll_code_unavailable', 'No se pudo generar un código. Inténtalo otra vez.')
}

/** Estado de un código para que el admin sepa cuándo cerrar el QR (polling) */
export async function enrollCodeStatus(tx: Tx, id: string, now = new Date()) {
  const [row] = await tx
    .select({ code: deviceEnrollCodes, deviceName: devices.name })
    .from(deviceEnrollCodes)
    .leftJoin(devices, eq(devices.id, deviceEnrollCodes.deviceId))
    .where(eq(deviceEnrollCodes.id, id))
  if (!row) throw notFound('Código')
  const { code } = row
  const status = code.usedAt ? 'used' : code.expiresAt <= now ? 'expired' : 'pending'
  return {
    id: code.id,
    status: status as 'pending' | 'used' | 'expired',
    expiresAt: code.expiresAt.toISOString(),
    device: code.deviceId ? { id: code.deviceId, name: row.deviceName ?? code.name } : null
  }
}

const enrollError = (code: 'enroll_code_invalid' | 'enroll_code_used' | 'enroll_code_expired', attemptsLeft: number) =>
  new DomainError(
    400,
    code,
    {
      enroll_code_invalid: 'Ese código no existe. Revisa los 6 dígitos o pide uno nuevo al administrador.',
      enroll_code_used: 'Ese código ya se usó. Pide uno nuevo al administrador.',
      enroll_code_expired: 'Ese código venció (dura 10 minutos). Pide uno nuevo al administrador.'
    }[code],
    { attemptsLeft }
  )

export interface EnrollInput {
  tenantId: string
  code: string
  /** Nombre que escribe quien autoriza; si no, el que puso el admin al pedir el código */
  name?: string | null
  ip: string
  /** Hash del token que ya tenía el aparato: se revoca al reautorizarlo */
  previousTokenHash?: string | null
}

/** Crea el aparato con un token nuevo (en BD solo va su sha256). Lo usan el canje de código y el enlace de activación. */
export async function createDevice(tx: Tx, input: { tenantId: string; name: string; createdBy: string | null; now?: Date }) {
  const now = input.now ?? new Date()
  const token = newDeviceToken()
  const [device] = await tx
    .insert(devices)
    .values({ tenantId: input.tenantId, name: input.name, tokenHash: sha256(token), createdBy: input.createdBy, createdAt: now, lastSeenAt: now })
    .returning({ id: devices.id, name: devices.name })
  return { device: device!, token }
}

type EnrollResult = { ok: true; device: { id: string; name: string }; token: string } | { ok: false; error: DomainError }

/**
 * Canjea un código por un dispositivo nuevo. Frenado por IP (10 fallos → espera); el
 * error se devuelve fuera de la transacción para que el fallo quede contado.
 */
export async function enrollDevice(input: EnrollInput, db?: Db): Promise<{ device: { id: string; name: string }; token: string }> {
  const result = await withTenant(
    input.tenantId,
    async ({ tx }): Promise<EnrollResult> => {
      const now = new Date()
      const subjects = [`enroll:${input.ip}`]
      const throttle = await lockThrottle(tx, input.tenantId, subjects, now)
      if (throttle.locked) return { ok: false, error: tooManyAttempts(throttle.locked) }

      const [row] = await tx
        .select()
        .from(deviceEnrollCodes)
        .where(eq(deviceEnrollCodes.codeHash, sha256(input.code)))
        .orderBy(desc(deviceEnrollCodes.createdAt))
        .limit(1)
        .for('update')
      const failure = !row ? 'enroll_code_invalid' : row.usedAt ? 'enroll_code_used' : row.expiresAt <= now ? 'enroll_code_expired' : null
      if (failure) return { ok: false, error: enrollError(failure, await recordThrottleFailure(tx, throttle, now)) }
      await clearThrottle(tx, subjects)

      if (input.previousTokenHash) {
        await tx
          .update(devices)
          .set({ revokedAt: now, sessionId: null })
          .where(and(eq(devices.tokenHash, input.previousTokenHash), isNull(devices.revokedAt)))
      }
      const { device, token } = await createDevice(tx, { tenantId: input.tenantId, name: input.name?.trim() || row!.name, createdBy: row!.createdBy, now })
      await tx.update(deviceEnrollCodes).set({ usedAt: now, deviceId: device.id }).where(eq(deviceEnrollCodes.id, row!.id))
      return { ok: true, device, token }
    },
    { db }
  )
  if (!result.ok) throw result.error
  return { device: result.device, token: result.token }
}

/** Dispositivo vigente (no revocado) con ese token en el tenant de la transacción; anota el último uso */
export async function findActiveDevice(tx: Tx, tokenHash: string, now = new Date()) {
  const [device] = await tx
    .select({ id: devices.id, name: devices.name, lastSeenAt: devices.lastSeenAt })
    .from(devices)
    .where(and(eq(devices.tokenHash, tokenHash), isNull(devices.revokedAt)))
  if (!device) return null
  await touchDevice(tx, device, now)
  return { id: device.id, name: device.name }
}

/** Escribe last_seen_at solo si pasaron 5 min desde la última vez */
export async function touchDevice(tx: Tx, device: { id: string; lastSeenAt: Date | null }, now = new Date()) {
  if (device.lastSeenAt && now.getTime() - device.lastSeenAt.getTime() < LAST_SEEN_EVERY_MS) return
  await tx.update(devices).set({ lastSeenAt: now }).where(eq(devices.id, device.id))
}

/** Cierra la sesión del aparato solo si sigue siendo esa (una copia vieja no cierra la nueva) */
export async function endDeviceSession(tx: Tx, deviceId: string, sessionId: string) {
  await tx
    .update(devices)
    .set({ sessionId: null })
    .where(and(eq(devices.id, deviceId), eq(devices.sessionId, sessionId)))
}

export async function listDevices(tx: Tx, currentDeviceId?: string | null) {
  const rows = await tx
    .select({
      id: devices.id,
      name: devices.name,
      createdAt: devices.createdAt,
      lastSeenAt: devices.lastSeenAt,
      revokedAt: devices.revokedAt,
      createdById: devices.createdBy,
      createdByName: users.name
    })
    .from(devices)
    .leftJoin(users, eq(users.id, devices.createdBy))
    .orderBy(sql`${devices.revokedAt} is not null`, sql`${devices.lastSeenAt} desc nulls last`, desc(devices.createdAt))
  return rows.map(({ createdById, createdByName, ...d }) => ({
    ...d,
    createdBy: createdById ? { id: createdById, name: createdByName ?? null } : null,
    current: d.id === currentDeviceId
  }))
}

export async function renameDevice(tx: Tx, id: string, name: string) {
  const [row] = await tx.update(devices).set({ name }).where(eq(devices.id, id)).returning({ id: devices.id, name: devices.name })
  if (!row) throw notFound('Dispositivo')
  return row
}

/** Revoca por token (scripts de capturas: cada corrida suelta el aparato que autorizó) */
export async function revokeDeviceByToken(tx: Tx, token: string) {
  const rows = await tx
    .update(devices)
    .set({ revokedAt: new Date(), sessionId: null })
    .where(and(eq(devices.tokenHash, sha256(token)), isNull(devices.revokedAt)))
    .returning({ id: devices.id })
  return rows.length
}

/** Revoca el aparato y su sesión viva. No deja revocar el propio: el admin quedaría fuera */
export async function revokeDevice(tx: Tx, id: string, currentDeviceId?: string | null, now = new Date()) {
  if (id === currentDeviceId) {
    throw conflict('cannot_revoke_current', 'No puedes revocar el dispositivo que estás usando. Hazlo desde otro dispositivo autorizado.')
  }
  const [row] = await tx
    .update(devices)
    .set({ revokedAt: sql`coalesce(${devices.revokedAt}, ${now.toISOString()}::timestamptz)`, sessionId: null })
    .where(eq(devices.id, id))
    .returning({ id: devices.id, name: devices.name, revokedAt: devices.revokedAt })
  if (!row) throw notFound('Dispositivo')
  return row
}
