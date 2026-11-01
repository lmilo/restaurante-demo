import { z } from 'zod'
import { withTenant } from '../../db/tenant'
import { resolveTenantId } from '../../domain/auth'
import { loadSettings } from '../../domain/menu'

/** Marca pública del tenant (nombre, logo, colores) para pintar el login antes de tener sesión */
export default defineEventHandler(async (event) => {
  const q = query(event, z.object({ tenant: z.string().min(1).max(60).optional() }))
  const tenantId = await resolveTenantId(q.tenant ?? useRuntimeConfig().defaultTenantSlug)
  if (!tenantId) throw createError({ statusCode: 404, statusMessage: 'tenant_not_found', message: 'Restaurante no encontrado', data: { code: 'tenant_not_found' } })
  const settings = await withTenant(tenantId, (ctx) => loadSettings(ctx))
  return { brand: settings.brand }
})
