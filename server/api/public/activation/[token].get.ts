import { DomainError } from '../../../domain/errors'
import { ACTIVATION_TOKEN_RE, activationInvalid, peekActivation } from '../../../domain/activation'
import { createRateLimiter } from '../../../utils/rateLimit'

const limiter = createRateLimiter(60, 15 * 60_000)

/** Qué bar activa el enlace. Público: la autoridad es el token (256 bits); sin sesión y sin caché. */
export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'no-store')
  setHeader(event, 'Referrer-Policy', 'no-referrer')
  try {
    const token = getRouterParam(event, 'token') ?? ''
    if (!ACTIVATION_TOKEN_RE.test(token)) throw activationInvalid()
    const hit = limiter.hit(clientIp(event))
    if (!hit.ok) {
      setHeader(event, 'Retry-After', Math.ceil(hit.retryAfterMs / 1000))
      throw new DomainError(429, 'too_many_attempts', 'Demasiados intentos. Espera unos minutos.')
    }
    const { tenantId: _tenantId, ...info } = await peekActivation(token)
    return info
  } catch (err) {
    throw toHttpError(err)
  }
})
