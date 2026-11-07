import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { and, asc, eq } from 'drizzle-orm'
import type { H3Event } from 'h3'
import type { Role } from '../../shared/types'
import { counters, diningTables, users } from '../db/schema'
import type { TenantCtx } from '../db/tenant'
import { SCRIPT_TABLE } from '../domain/demoScript'
import { loadSettings } from '../domain/menu'

/**
 * Sesión por marco del modo presentación (/demo).
 *
 * Los iframes de /demo comparten el tarro de cookies del navegador: si cada marco
 * iniciara sesión, la última cookie pisaría a las otras. En vez de eso, /demo pide
 * un token firmado por rol y cada marco lo manda en `?demoFrame=` (carga del
 * documento, SSE) o en la cabecera `x-demo-frame` (fetch). El middleware lo
 * convierte en la sesión de esa petición, sin tocar la cookie.
 *
 * - Solo existe con NUXT_DEMO_MODE=true en runtime (por defecto false): sin eso el
 *   middleware ni lo mira. Lo emite solo un admin del tenant de demo.
 * - Vive 2 h, lleva la versión de sesión del usuario y la época de demo: desactivar
 *   al usuario, cambiarle rol o PIN, o reiniciar la demo lo revoca (server/utils/api.ts).
 * - En query solo se acepta para GET (documento del iframe y EventSource, que no
 *   pueden mandar cabeceras); toda escritura exige la cabecera.
 */

export const DEMO_FRAME_PARAM = 'demoFrame'
export const DEMO_FRAME_HEADER = 'x-demo-frame'
export const FRAME_TTL_MS = 2 * 60 * 60 * 1000

export interface FrameUser {
  id: string
  tenantId: string
  name: string
  role: Role
  sessionVersion: number
  demoEpoch: number
}

interface Payload {
  u: string
  t: string
  n: string
  r: Role
  v: number
  e: number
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
  const payload: Payload = { u: user.id, t: user.tenantId, n: user.name, r: user.role, v: user.sessionVersion, e: user.demoEpoch, exp: now + FRAME_TTL_MS }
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
    if (typeof p.exp !== 'number' || p.exp < now || typeof p.v !== 'number' || typeof p.e !== 'number') return null
    return { id: p.u, tenantId: p.t, name: p.n, role: p.r, sessionVersion: p.v, demoEpoch: p.e }
  } catch {
    // La firma ya era válida pero el payload no es JSON: token rechazado, nunca un 500
    return null
  }
}

export const mintFrameToken = (user: FrameUser) => signFrameToken(user, sessionSecret())
export const readFrameToken = (token: string) => verifyFrameToken(token, sessionSecret())

/** Token del marco en esta petición (cabecera, o query solo en GET/HEAD), o null */
export function frameTokenOf(event: H3Event): { token: string; fromQuery: boolean } | null {
  const header = getHeader(event, DEMO_FRAME_HEADER)
  if (header) return { token: header, fromQuery: false }
  const q = getQuery(event)[DEMO_FRAME_PARAM]
  return typeof q === 'string' && q ? { token: q, fromQuery: true } : null
}

/**
 * Tokens de marco por rol para /demo. Cada rol usa el primer usuario activo de ese
 * rol; el admin, a sí mismo. Los firma con la época de demo vigente.
 */
export async function buildDemoFrames(ctx: TenantCtx, admin: { userId: string; name: string }) {
  const staff = await ctx.tx.select().from(users).where(eq(users.active, true)).orderBy(asc(users.name))
  const [c] = await ctx.tx.select({ value: counters.value }).from(counters).where(eq(counters.name, 'demo_epoch'))
  const demoEpoch = c?.value ?? 0
  const frame = (u: typeof users.$inferSelect | undefined) =>
    u
      ? {
          token: mintFrameToken({ id: u.id, tenantId: ctx.tenantId, name: u.name, role: u.role, sessionVersion: u.sessionVersion, demoEpoch }),
          name: u.name
        }
      : null
  const pick = (role: Role) => staff.find((u) => u.role === role)
  const [table] = await ctx.tx
    .select({ id: diningTables.id, qrToken: diningTables.qrToken })
    .from(diningTables)
    .where(and(eq(diningTables.label, SCRIPT_TABLE), eq(diningTables.active, true)))
  // /demo arma sus marcos y su guion con los módulos del bar: sin caja no hay marco de caja
  const { modules } = await loadSettings(ctx)
  return {
    modules,
    frames: {
      mesera: frame(pick('mesero')),
      cocina: frame(pick('cocina')),
      caja: modules.cashier ? frame(pick('cajero')) : null,
      admin: frame(staff.find((u) => u.id === admin.userId))
    },
    table: table ? { id: table.id, label: SCRIPT_TABLE, qrToken: table.qrToken } : null
  }
}
