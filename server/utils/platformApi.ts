import type { H3Event } from 'h3'
import { DomainError } from '../domain/errors'
import { readSession, type PlatformSession, type PlatformUser } from '../domain/platform/sessions'
import { SLUG_RE } from '../domain/platform/scope'
import { toHttpError } from './api'
import { clearPlatformCookie, platformCookieName, readPlatformToken } from './platformSession'

export interface PlatformCtx {
  session: PlatformSession
  user: PlatformUser
}

/**
 * Handler del panel de proveedor. Sesión de servidor propia (no nuxt-auth-utils): lee su cookie, valida el
 * token contra `platform.sessions` y, salvo `mfa: false`, exige que la sesión ya haya pasado el segundo factor.
 * Toda respuesta lleva `Cache-Control: no-store`.
 */
export function definePlatformHandler<T>(fn: (event: H3Event, ctx: PlatformCtx) => Promise<T>, opts: { mfa?: boolean } = {}) {
  const needMfa = opts.mfa ?? true
  return defineEventHandler(async (event) => {
    setHeader(event, 'Cache-Control', 'no-store')
    try {
      const token = readPlatformToken(event)
      const ctx = token ? await readSession(token) : null
      if (!ctx) {
        // Cookie presente pero inservible (vencida, revocada): se borra para no repetir el 401 eternamente
        if (getCookie(event, platformCookieName())) clearPlatformCookie(event)
        throw new DomainError(401, 'platform_unauthenticated', 'Inicia sesión')
      }
      if (needMfa && !ctx.session.mfaAt) throw new DomainError(401, 'platform_mfa_required', 'Falta la verificación en dos pasos')
      return await fn(event, ctx)
    } catch (err) {
      throw toHttpError(err)
    }
  })
}

/** Slug del bar en la URL (validado contra la regex; no toca la base) */
export function platformSlug(event: H3Event): string {
  const slug = getRouterParam(event, 'slug') ?? ''
  if (!SLUG_RE.test(slug)) throw toHttpError(new DomainError(400, 'invalid_slug', 'El identificador del restaurante no es válido'))
  return slug
}
