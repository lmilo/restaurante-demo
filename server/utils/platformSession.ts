import type { H3Event } from 'h3'

// Cookie de sesión del panel de proveedor: propia, sin relación con la de nuxt-auth-utils del personal.
// `__Host-` exige Secure, path=/ y sin Domain: ningún subdominio puede plantarla. En desarrollo (http) va sin prefijo.
const isProd = () => process.env.NODE_ENV === 'production'
export const platformCookieName = () => (isProd() ? '__Host-plat' : 'plat_sid')

const MAX_AGE_S = 8 * 60 * 60

const flags = () => ({ httpOnly: true, sameSite: 'strict', secure: isProd(), path: '/' }) as const

export function setPlatformCookie(event: H3Event, token: string) {
  setCookie(event, platformCookieName(), token, { ...flags(), maxAge: MAX_AGE_S })
}

export function clearPlatformCookie(event: H3Event) {
  deleteCookie(event, platformCookieName(), flags())
}

/** El token mide 43 caracteres; algo mucho más largo es basura y ni se consulta */
export function readPlatformToken(event: H3Event): string | null {
  const t = getCookie(event, platformCookieName())
  return t && t.length <= 128 ? t : null
}
