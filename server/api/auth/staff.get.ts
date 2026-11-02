import { z } from 'zod'
import { listStaff, resolveTenantId } from '../../domain/auth'

/**
 * Nombres y roles para el teclado de PIN. Solo desde un dispositivo autorizado:
 * sin la cookie `device` responde 403 device_not_enrolled y no revela la lista.
 */
export default defineEventHandler(async (event) => {
  const q = query(event, z.object({ tenant: z.string().min(1).max(60).optional() }))
  const tenantId = await resolveTenantId(q.tenant ?? useRuntimeConfig().defaultTenantSlug)
  if (!tenantId) throw createError({ statusCode: 404, statusMessage: 'tenant_not_found', message: 'Restaurante no encontrado', data: { code: 'tenant_not_found' } })
  const device = await requireDevice(event, tenantId)
  return { device: { name: device.name }, users: await listStaff(tenantId) }
})
