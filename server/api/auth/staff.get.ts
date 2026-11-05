import { z } from 'zod'
import { deviceNotEnrolled, listStaff } from '../../domain/auth'

/**
 * Nombres y roles para el teclado de PIN. Solo desde un dispositivo autorizado:
 * sin dispositivo vigente en ese restaurante responde 403 device_not_enrolled (con `tenant`) y no revela la lista.
 */
export default defineEventHandler(async (event) => {
  const q = query(event, z.object({ tenant: z.string().min(1).max(60).optional() }))
  const { tenantId, slug, needsEnroll } = await resolveAuthTenant(event, q.tenant)
  if (!tenantId) throw createError({ statusCode: 404, statusMessage: 'tenant_not_found', message: 'Restaurante no encontrado', data: { code: 'tenant_not_found' } })
  // Sin dispositivo vigente en ESE restaurante: pide autorizarlo ahí, nunca lista a otro tenant
  if (needsEnroll) throw toHttpError(deviceNotEnrolled(slug))
  const device = await requireDevice(event, tenantId, slug)
  return { device: { name: device.name }, tenant: { slug }, users: await listStaff(tenantId) }
})
