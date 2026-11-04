import { z } from 'zod'
import { resolveTenantId } from '../../domain/auth'
import { enrollDevice } from '../../domain/devices'
import { DomainError } from '../../domain/errors'

const schema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'El código tiene 6 dígitos'),
  name: z.string().trim().max(60).optional(),
  tenant: z.string().min(1).max(60).optional()
})

/**
 * Autoriza este aparato con un código de un solo uso (emitido por un admin o por
 * `pnpm device:code`). Pone la cookie `device` (httpOnly, 1 año). Si el aparato ya
 * tenía una, la anterior queda revocada.
 */
export default defineEventHandler(async (event) => {
  const input = await body(event, schema)
  try {
    const slug = authTenantSlug(event, input.tenant)
    const tenantId = await resolveTenantId(slug)
    if (!tenantId) throw new DomainError(404, 'tenant_not_found', 'Restaurante no encontrado')
    const { device, token } = await enrollDevice({ tenantId, code: input.code, name: input.name, ip: clientIp(event), previousTokenHash: deviceTokenHash(event) })
    setDeviceCookie(event, token, slug)
    // La sesión que hubiera en este navegador era de otro aparato: se cierra
    await clearUserSession(event)
    return { device }
  } catch (err) {
    throw toHttpError(err)
  }
})
