import { z } from 'zod'
import { loginWithPin, resolveTenantId } from '../../domain/auth'
import { DomainError } from '../../domain/errors'
import { pin } from '../../utils/schemas'

const schema = z.object({
  pin,
  userId: z.uuid().optional(),
  tenant: z.string().min(1).max(60).optional()
})

export default defineEventHandler(async (event) => {
  const input = await body(event, schema)
  const slug = input.tenant ?? useRuntimeConfig().defaultTenantSlug
  try {
    const tenantId = await resolveTenantId(slug)
    if (!tenantId) throw new DomainError(404, 'tenant_not_found', 'Restaurante no encontrado')
    const ip = getRequestIP(event, { xForwardedFor: true }) ?? 'local'
    const user = await loginWithPin({ tenantId, pin: input.pin, userId: input.userId }, `${tenantId}:${ip}:${input.userId ?? '*'}`)
    await setUserSession(event, { user, loggedInAt: new Date().toISOString() })
    return { user }
  } catch (err) {
    throw toHttpError(err)
  }
})
