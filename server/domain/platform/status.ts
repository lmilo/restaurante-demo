import { eq } from 'drizzle-orm'
import { tenants } from '../../db/schema'
import type { TenantCtx } from '../../db/tenant'
import { ALL_STAFF_CHANNELS } from '../channels'
import { conflict, notFound } from '../errors'
import { audit } from './audit'

export type TenantStatus = 'active' | 'past_due' | 'suspended'
export const TENANT_STATUSES: readonly TenantStatus[] = ['active', 'past_due', 'suspended']

/**
 * Cambia el estado del bar. Solo corre con el rol de plataforma (la app no tiene UPDATE sobre `status`).
 * La confirmación por slug para suspender se valida en el endpoint, que es quien conoce el slug de la URL.
 */
export async function setStatus(ctx: TenantCtx, input: { status: TenantStatus; reason: string; actorId: string | null }, now = new Date()) {
  const [row] = await ctx.tx.select({ status: tenants.status }).from(tenants).where(eq(tenants.id, ctx.tenantId)).for('update')
  if (!row) throw notFound('Restaurante')
  if (row.status === input.status) throw conflict('status_unchanged', 'El restaurante ya está en ese estado')
  await ctx.tx.update(tenants).set({ status: input.status, statusChangedAt: now }).where(eq(tenants.id, ctx.tenantId))
  ctx.emit({ type: 'settings.updated', channels: ALL_STAFF_CHANNELS, payload: {} })
  await audit(ctx.tx, {
    actorId: input.actorId,
    tenantId: ctx.tenantId,
    action: 'tenant.status_changed',
    detail: { from: row.status, to: input.status, reason: input.reason }
  })
  return { status: input.status, statusChangedAt: now.toISOString() }
}
