import { ACTIVATION_TOKEN_RE, activationInput, activationInvalid, consumeActivation } from '../../../domain/activation'
import { DomainError } from '../../../domain/errors'
import { createRateLimiter } from '../../../utils/rateLimit'
import { originStatus } from '../../../utils/sameOrigin'

const limiter = createRateLimiter(10, 15 * 60_000)

/**
 * Canje del enlace de activación: crea al admin y el aparato, y deja a esta persona dentro por el mismo
 * camino que login/device (cookie `device_<tenant>` + sesión del personal). Público, así que exige Origin
 * del mismo host y frena por IP. No usa el freno persistente `enroll:<ip>`: ese vive por tenant y aquí
 * el tenant solo se conoce con un token válido, que es de 256 bits y no se adivina.
 */
export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'no-store')
  setHeader(event, 'Referrer-Policy', 'no-referrer')
  try {
    if (originStatus(event) !== 'same') throw new DomainError(403, 'origin_required', 'Activa tu bar desde el enlace que te mandó Otra Ronda.')
    const token = getRouterParam(event, 'token') ?? ''
    if (!ACTIVATION_TOKEN_RE.test(token)) throw activationInvalid()
    const hit = limiter.hit(clientIp(event))
    if (!hit.ok) {
      setHeader(event, 'Retry-After', Math.ceil(hit.retryAfterMs / 1000))
      throw new DomainError(429, 'too_many_attempts', 'Demasiados intentos. Espera unos minutos.', { retryAfterMs: hit.retryAfterMs })
    }
    const input = await body(event, activationInput)
    const r = await consumeActivation(token, input)
    setDeviceCookie(event, r.deviceToken, r.tenantId, r.slug)
    await replaceUserSession(event, { user: r.user, loggedInAt: new Date().toISOString(), secure: { v: r.sessionVersion, d: r.device.id, sid: r.sid } })
    return { redirect: '/admin/bienvenida' }
  } catch (err) {
    throw toHttpError(err)
  }
})
