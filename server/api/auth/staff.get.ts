import { z } from 'zod'
import { listStaff, resolveTenantId } from '../../domain/auth'

/** Lista pública de nombres y roles para el teclado de PIN (sin datos sensibles) */
export default defineEventHandler(async (event) => {
  const q = query(event, z.object({ tenant: z.string().min(1).max(60).optional() }))
  const tenantId = await resolveTenantId(q.tenant ?? useRuntimeConfig().defaultTenantSlug)
  if (!tenantId) throw createError({ statusCode: 404, statusMessage: 'tenant_not_found', message: 'Restaurante no encontrado', data: { code: 'tenant_not_found' } })
  return { users: await listStaff(tenantId) }
})
