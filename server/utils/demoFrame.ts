import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'
import type { Role } from '../../shared/types'

/**
 * Sesión por marco del modo presentación (/demo).
 *
 * Los iframes de /demo comparten el tarro de cookies del navegador: si cada marco
 * iniciara sesión, la última cookie pisaría a las otras. En vez de eso, /demo pide
 * un token firmado por rol y cada marco lo manda en `?demoFrame=` (carga del
 * documento, SSE) o en la cabecera `x-demo-frame` (fetch). El middleware lo
 * convierte en la sesión de esa petición, sin tocar la cookie.
 *
 * Solo existe con DEMO_MODE=true: sin esa variable el middleware ni lo mira, así
 * que en producción no abre ninguna puerta. Lo emite solo un admin del tenant.
 */

export const DEMO_FRAME_PARAM = 'demoFrame'
export const DEMO_FRAME_HEADER = 'x-demo-frame'
const TTL_MS = 12 * 60 * 60 * 1000

export interface FrameUser {
  id: string
  tenantId: string
  name: string
  role: Role
}

interface Payload {
  u: string
  t: string
  n: string
  r: Role
  exp: number
}

function sessionSecret() {
  const password = useRuntimeConfig().session.password
  if (!password) throw new Error('NUXT_SESSION_PASSWORD no está definido')
  return password
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url')
// Clave derivada: el token nunca firma con la misma clave que sella la cookie
const sign = (data: string, secret: string) =>
  createHmac('sha256', createHash('sha256').update(`demo-frame:${secret}`).digest()).update(data).digest()

/** Firma pura (testeable): payload en base64url + HMAC-SHA256 */
export function signFrameToken(user: FrameUser, secret: string, now = Date.now()): string {
  const payload: Payload = { u: user.id, t: user.tenantId, n: user.name, r: user.role, exp: now + TTL_MS }
  const data = b64(JSON.stringify(payload))
  return `${data}.${b64(sign(data, secret))}`
}

export function verifyFrameToken(token: string, secret: string, now = Date.now()): FrameUser | null {
  const [data, mac] = token.split('.')
  if (!data || !mac) return null
  const expected = sign(data, secret)
  const got = Buffer.from(mac, 'base64url')
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null
  try {
    const p = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as Payload
    if (typeof p.exp !== 'number' || p.exp < now) return null
    return { id: p.u, tenantId: p.t, name: p.n, role: p.r }
  } catch {
    return null
  }
}

export const mintFrameToken = (user: FrameUser) => signFrameToken(user, sessionSecret())
export const readFrameToken = (token: string) => verifyFrameToken(token, sessionSecret())

/** Token del marco en esta petición (query o cabecera), o null */
export function frameTokenOf(event: H3Event): string | null {
  const header = getHeader(event, DEMO_FRAME_HEADER)
  if (header) return header
  const q = getQuery(event)[DEMO_FRAME_PARAM]
  return typeof q === 'string' && q ? q : null
}
