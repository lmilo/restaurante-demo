import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { loginWithPin, resolveTenantId } from '../../domain/auth'
import { DomainError } from '../../domain/errors'
import { pin } from '../../utils/schemas'

// userId obligatorio: el PIN identifica a la persona elegida en el teclado, nunca se busca entre todos
const schema = z.object({
  pin,
  userId: z.uuid(),
  tenant: z.string().min(1).max(60).optional()
})

/**
 * Login por PIN, solo desde un dispositivo autorizado (cookie `device`). La sesión
 * guarda el aparato y un id de sesión (`sid`) que queda como la única sesión viva del
 * aparato (devices.session_id): el logout o un login nuevo invalidan las copias viejas.
 */
export default defineEventHandler(async (event) => {
  const input = await body(event, schema)
  const slug = input.tenant ?? useRuntimeConfig().defaultTenantSlug
  try {
    const tenantId = await resolveTenantId(slug)
    if (!tenantId) throw new DomainError(404, 'tenant_not_found', 'Restaurante no encontrado')
    const device = await requireDevice(event, tenantId)
    const sid = randomUUID()
    const { sessionVersion, ...user } = await loginWithPin({ tenantId, userId: input.userId, pin: input.pin, ip: clientIp(event), deviceId: device.id, sessionId: sid })
    await replaceUserSession(event, { user, loggedInAt: new Date().toISOString(), secure: { v: sessionVersion, d: device.id, sid } })
    return { user }
  } catch (err) {
    throw toHttpError(err)
  }
})
