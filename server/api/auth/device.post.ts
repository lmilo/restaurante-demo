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
 * `pnpm device:code`). Pone la cookie `device_<tenant>` (httpOnly, 1 año): un mismo navegador puede
 * autorizarse en varios restaurantes. Si ya tenía una para ese restaurante, la anterior queda revocada.
 */
export default defineEventHandler(async (event) => {
  const input = await body(event, schema)
  try {
    const slug = authTenantSlug(event, input.tenant)
    const tenantId = await resolveTenantId(slug)
    if (!tenantId) throw new DomainError(404, 'tenant_not_found', 'Restaurante no encontrado')
    const { device, token } = await enrollDevice({ tenantId, code: input.code, name: input.name, ip: clientIp(event), previousTokenHash: deviceTokenHash(event, tenantId) })
    setDeviceCookie(event, token, tenantId, slug)
    // Si la sesión de este navegador era de este restaurante, era del aparato viejo: se cierra.
    // Una sesión de otro restaurante no depende de esta cookie y se conserva.
    const session = await getUserSession(event)
    if (session.user?.tenantId === tenantId) await clearUserSession(event)
    return { device }
  } catch (err) {
    throw toHttpError(err)
  }
})
