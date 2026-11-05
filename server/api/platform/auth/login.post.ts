import { z } from 'zod'
import { toHttpError, body } from '../../../utils/api'
import { clientIp } from '../../../utils/clientIp'
import { createRateLimiter } from '../../../utils/rateLimit'
import { setPlatformCookie } from '../../../utils/platformSession'
import { DomainError } from '../../../domain/errors'
import { loginWithPassword } from '../../../domain/platform/auth'

// Freno por IP además del de la cuenta: quien prueba muchos correos desde un mismo lugar
const limiter = createRateLimiter(20, 15 * 60_000)

const Body = z.object({ email: z.string().trim().min(1).max(254), password: z.string().min(1).max(256) })

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'no-store')
  try {
    const { email, password } = await body(event, Body)
    const ip = clientIp(event)
    const hit = limiter.hit(ip)
    if (!hit.ok) {
      setHeader(event, 'Retry-After', Math.ceil(hit.retryAfterMs / 1000))
      throw new DomainError(429, 'too_many_attempts', 'Demasiados intentos desde esta red. Espera unos minutos.', { retryAfterMs: hit.retryAfterMs })
    }
    const { token, next } = await loginWithPassword(email, password, { ip, ua: getHeader(event, 'user-agent') })
    setPlatformCookie(event, token)
    return { next }
  } catch (err) {
    throw toHttpError(err)
  }
})
