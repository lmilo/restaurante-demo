import { eq } from 'drizzle-orm'
import type { TenantModules } from '../../../shared/types'
import { tenants } from '../../db/schema'
import type { TenantCtx } from '../../db/tenant'
import { ALL_STAFF_CHANNELS } from '../channels'
import { getSettings } from '../admin'
import { notFound } from '../errors'
import { audit } from './audit'

/**
 * Cambia los módulos del plan (merge sobre los actuales) y avisa a las pantallas abiertas del restaurante.
 * Solo corre con el rol de plataforma: con el rol de la app el UPDATE falla por permiso (42501), que es
 * justo lo que se quiere (el admin de un restaurante no puede cambiar lo que paga).
 */
export async function setModules(ctx: TenantCtx, patch: Partial<TenantModules>) {
  const [row] = await ctx.tx.select({ modules: tenants.modules }).from(tenants).where(eq(tenants.id, ctx.tenantId))
  if (!row) throw notFound('Tenant')
  const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))
  await ctx.tx.update(tenants).set({ modules: { ...row.modules, ...defined } }).where(eq(tenants.id, ctx.tenantId))
  ctx.emit({ type: 'settings.updated', channels: ALL_STAFF_CHANNELS, payload: {} })
  return getSettings(ctx)
}

/** setModules + rastro de auditoría con el antes y el después (solo los módulos, nada más) */
export async function changeModules(ctx: TenantCtx, patch: Partial<TenantModules>, actorId: string | null) {
  const [row] = await ctx.tx.select({ modules: tenants.modules }).from(tenants).where(eq(tenants.id, ctx.tenantId))
  if (!row) throw notFound('Restaurante')
  const settings = await setModules(ctx, patch)
  await audit(ctx.tx, { actorId, tenantId: ctx.tenantId, action: 'tenant.modules_changed', detail: { from: row.modules, to: settings.settings.modules } })
  return settings
}
