import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { deviceNotEnrolled, loginWithPin } from '../../domain/auth'
import { DomainError } from '../../domain/errors'
import { pin } from '../../utils/schemas'

// userId obligatorio: el PIN identifica a la persona elegida en el teclado, nunca se busca entre todos
const schema = z.object({
  pin,
  userId: z.uuid(),
  tenant: z.string().min(1).max(60).optional()
})

/**
 * Login por PIN, solo desde un dispositivo autorizado (cookie `device_<tenant>`). La sesión
 * guarda el aparato y un id de sesión (`sid`) que queda como la única sesión viva del
 * aparato (devices.session_id): el logout o un login nuevo invalidan las copias viejas.
 */
export default defineEventHandler(async (event) => {
  const input = await body(event, schema)
  try {
    const { tenantId, slug, needsEnroll } = await resolveAuthTenant(event, input.tenant)
    if (!tenantId) throw new DomainError(404, 'tenant_not_found', 'Restaurante no encontrado')
    if (needsEnroll) throw deviceNotEnrolled(slug)
    const device = await requireDevice(event, tenantId, slug)
    const sid = randomUUID()
    const { sessionVersion, ...user } = await loginWithPin({ tenantId, userId: input.userId, pin: input.pin, ip: clientIp(event), deviceId: device.id, sessionId: sid })
    await replaceUserSession(event, { user, loggedInAt: new Date().toISOString(), secure: { v: sessionVersion, d: device.id, sid } })
    // Último restaurante usado: el que se muestra la próxima vez sin ?tenant=
    markLastTenant(event, slug)
    return { user }
  } catch (err) {
    throw toHttpError(err)
  }
})
