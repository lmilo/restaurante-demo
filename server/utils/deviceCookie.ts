import type { H3Event } from 'h3'
import { deviceNotEnrolled, resolveDeviceTenant, resolveTenantId } from '../domain/auth'
import { barResolved, decideAuthTenant, deviceCookieName, deviceTokenFor, LEGACY_DEVICE_COOKIE, tenantIdOfDeviceCookie, type ValidDevice } from '../domain/deviceTenant'
import { findActiveDevice, sha256 } from '../domain/devices'
import { withTenant } from '../db/tenant'

const ONE_YEAR_S = 365 * 24 * 60 * 60

/** Slug del restaurante donde se entró por última vez: solo una pista de cuál mostrar, la verdad son los tokens */
export const DEVICE_TENANT_COOKIE = 'device_tenant'
const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/

const cookieOpts = () => ({ httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: ONE_YEAR_S }) as const

/** Hash del token de dispositivo que vale para este tenant (su cookie, o la única vieja); null si no hay */
export function deviceTokenHash(event: H3Event, tenantId: string): string | null {
  const token = deviceTokenFor(tenantId, parseCookies(event))
  return token && token.length <= 128 ? sha256(token) : null
}

/** Guarda el token del tenant en SU cookie y lo marca como el último usado (la cookie única vieja se migra en `validDevices`) */
export function setDeviceCookie(event: H3Event, token: string, tenantId: string, tenantSlug: string) {
  setCookie(event, deviceCookieName(tenantId), token, cookieOpts())
  setCookie(event, DEVICE_TENANT_COOKIE, tenantSlug, cookieOpts())
}

export function markLastTenant(event: H3Event, slug: string) {
  if (getCookie(event, DEVICE_TENANT_COOKIE) !== slug) setCookie(event, DEVICE_TENANT_COOKIE, slug, cookieOpts())
}

/**
 * Tenants donde ESTE navegador tiene un dispositivo vigente (no revocado). Cada cookie `device_<id>`
 * debe resolver al tenant de su nombre. La cookie única vieja cuenta para el tenant al que resuelva y,
 * al usarla, se reescribe como cookie de ese tenant (migración suave).
 */
export async function validDevices(event: H3Event): Promise<ValidDevice[]> {
  const cookies = parseCookies(event)
  const found = new Map<string, ValidDevice>()
  for (const [name, token] of Object.entries(cookies)) {
    const id = tenantIdOfDeviceCookie(name)
    if (!id || !token || token.length > 128) continue
    const owned = await resolveDeviceTenant(sha256(token))
    if (owned && owned.tenantId === id) found.set(id, owned)
  }
  const legacy = cookies[LEGACY_DEVICE_COOKIE]
  if (legacy && legacy.length <= 128) {
    const owned = await resolveDeviceTenant(sha256(legacy))
    if (owned) {
      if (!found.has(owned.tenantId)) {
        setCookie(event, deviceCookieName(owned.tenantId), legacy, cookieOpts())
        found.set(owned.tenantId, owned)
      }
      deleteCookie(event, LEGACY_DEVICE_COOKIE, { path: '/' })
    }
  }
  return [...found.values()]
}

export interface AuthTenant {
  tenantId: string | null
  slug: string
  /** Este navegador no tiene un dispositivo vigente para ese tenant: hay que autorizarlo ahí */
  needsEnroll: boolean
  /** Hay un bar del que se puede mostrar la marca (ver `barResolved`) */
  barResolved: boolean
}

/** Tenant al ENROLAR (device.post): el explícito, si no la pista `device_tenant`, si no el de por defecto */
export function authTenantSlug(event: H3Event, explicit?: string): string {
  if (explicit) return explicit
  const hint = getCookie(event, DEVICE_TENANT_COOKIE)
  return hint && SLUG.test(hint) ? hint : useRuntimeConfig().defaultTenantSlug
}

/**
 * Tenant de una petición previa al login (reglas en `decideAuthTenant`). Con `?tenant=` jamás se cae
 * en otro restaurante: sin dispositivo válido ahí, `needsEnroll`.
 */
export async function resolveAuthTenant(event: H3Event, explicit?: string): Promise<AuthTenant> {
  const valid = await validDevices(event)
  const last = getCookie(event, DEVICE_TENANT_COOKIE)
  const d = decideAuthTenant({ explicit, last: last && SLUG.test(last) ? last : null, valid, defaultSlug: useRuntimeConfig().defaultTenantSlug })
  const tenantId = valid.find((v) => v.slug === d.slug)?.tenantId ?? (await resolveTenantId(d.slug))
  return { tenantId, slug: d.slug, needsEnroll: d.kind === 'enroll', barResolved: barResolved(explicit, d) }
}

/** Dispositivo vigente del tenant o 403 device_not_enrolled (sin revelar nada más) */
export async function requireDevice(event: H3Event, tenantId: string, slug?: string) {
  const hash = deviceTokenHash(event, tenantId)
  const device = hash ? await withTenant(tenantId, ({ tx }) => findActiveDevice(tx, hash)) : null
  if (!device) throw toHttpError(deviceNotEnrolled(slug))
  return device
}
