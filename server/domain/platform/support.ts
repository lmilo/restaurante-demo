import { randomInt } from 'node:crypto'
import { asc, eq, gt } from 'drizzle-orm'
import { devices, loginThrottle, users } from '../../db/schema'
import type { TenantCtx } from '../../db/tenant'
import { updateUser } from '../admin'
import { unlockUser } from '../auth'
import { createEnrollCode, listDevices, revokeDevice } from '../devices'
import { badRequest, notFound } from '../errors'
import { audit } from './audit'

/** El código viaja solo hacia quien lo pidió; el rastro guarda únicamente el nombre del equipo */
export async function supportEnrollCode(ctx: TenantCtx, input: { name: string; actorId: string | null }, origin: string, now = new Date()) {
  const created = await createEnrollCode(ctx, { name: input.name, createdBy: null }, now)
  await audit(ctx.tx, { actorId: input.actorId, tenantId: ctx.tenantId, action: 'support.enroll_code', detail: { deviceName: input.name } })
  // enrollUrl es relativa a la app del bar; el panel vive en otro origen (o detrás del túnel), no en localhost
  return { code: created.code, url: new URL(created.url, origin).toString(), expiresAt: created.expiresAt }
}

export const supportListDevices = (ctx: TenantCtx) => listDevices(ctx.tx)

export async function supportRevokeDevice(ctx: TenantCtx, deviceId: string, actorId: string | null) {
  const [before] = await ctx.tx.select({ revokedAt: devices.revokedAt }).from(devices).where(eq(devices.id, deviceId))
  const row = await revokeDevice(ctx.tx, deviceId)
  // Revocar de nuevo es idempotente (conserva el revokedAt original) y no deja un segundo rastro por la misma revocación
  if (before?.revokedAt) return row
  await audit(ctx.tx, { actorId, tenantId: ctx.tenantId, action: 'support.device_revoked', detail: { deviceId, deviceName: row.name } })
  return row
}

export async function listTenantUsers(ctx: TenantCtx, now = new Date()) {
  const list = await ctx.tx.select({ id: users.id, name: users.name, role: users.role, active: users.active }).from(users).orderBy(asc(users.name))
  const locked = await ctx.tx
    .select({ subject: loginThrottle.subject })
    .from(loginThrottle)
    .where(gt(loginThrottle.lockedUntil, now))
  const lockedIds = new Set(locked.filter((l) => l.subject.startsWith('user:')).map((l) => l.subject.split(':')[1]))
  return list.map((u) => ({ ...u, locked: lockedIds.has(u.id) }))
}

/** Solo admins: el proveedor no maneja PINs de meseras ni de caja. El PIN se devuelve una vez y no se guarda en claro. */
export async function resetAdminPin(ctx: TenantCtx, userId: string, actorId: string | null) {
  const [u] = await ctx.tx.select({ role: users.role }).from(users).where(eq(users.id, userId))
  if (!u) throw notFound('Usuario')
  if (u.role !== 'admin') throw badRequest('not_admin', 'Solo se puede restablecer el PIN de un administrador')
  const pin = String(randomInt(0, 10_000)).padStart(4, '0')
  // updateUser sube session_version: las sesiones abiertas de ese admin caen
  await updateUser(ctx, userId, { pin })
  await audit(ctx.tx, { actorId, tenantId: ctx.tenantId, action: 'support.pin_reset', detail: { userId } })
  return { pin }
}

export async function supportUnlockUser(ctx: TenantCtx, userId: string, actorId: string | null) {
  const [u] = await ctx.tx.select({ id: users.id }).from(users).where(eq(users.id, userId))
  if (!u) throw notFound('Usuario')
  const cleared = await unlockUser(ctx.tx, userId)
  await audit(ctx.tx, { actorId, tenantId: ctx.tenantId, action: 'support.user_unlocked', detail: { userId, cleared } })
  return { cleared }
}
