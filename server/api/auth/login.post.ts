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

export default defineEventHandler(async (event) => {
  const input = await body(event, schema)
  const slug = input.tenant ?? useRuntimeConfig().defaultTenantSlug
  try {
    const tenantId = await resolveTenantId(slug)
    if (!tenantId) throw new DomainError(404, 'tenant_not_found', 'Restaurante no encontrado')
    const { sessionVersion, ...user } = await loginWithPin({ tenantId, userId: input.userId, pin: input.pin, ip: clientIp(event) })
    await replaceUserSession(event, { user, loggedInAt: new Date().toISOString(), secure: { v: sessionVersion } })
    return { user }
  } catch (err) {
    throw toHttpError(err)
  }
})
