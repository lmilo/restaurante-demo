import type { H3Event } from 'h3'
import { deviceNotEnrolled, resolveDeviceTenant, resolveTenantId } from '../domain/auth'
import { findActiveDevice, sha256 } from '../domain/devices'
import { withTenant } from '../db/tenant'

/** Cookie del dispositivo autorizado: token aleatorio de 32 bytes, en BD solo su sha256 */
export const DEVICE_COOKIE = 'device'
const ONE_YEAR_S = 365 * 24 * 60 * 60

export function deviceTokenHash(event: H3Event): string | null {
  const token = getCookie(event, DEVICE_COOKIE)
  return token && token.length <= 128 ? sha256(token) : null
}

/** Slug del restaurante al que se autorizó el aparato: solo una pista; la verdad es el token (`resolveAuthTenant`) */
export const DEVICE_TENANT_COOKIE = 'device_tenant'
const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/

const cookieOpts = () => ({ httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: ONE_YEAR_S }) as const

export function setDeviceCookie(event: H3Event, token: string, tenantSlug?: string) {
  setCookie(event, DEVICE_COOKIE, token, cookieOpts())
  if (tenantSlug) setCookie(event, DEVICE_TENANT_COOKIE, tenantSlug, cookieOpts())
}

/**
 * Tenant al ENROLAR un aparato (device.post): `?tenant=` / `tenant` explícito, si no la pista
 * `device_tenant`, si no el de por defecto. Aquí manda lo explícito porque el aparato todavía no
 * pertenece a nadie (o está cambiando de restaurante).
 */
export function authTenantSlug(event: H3Event, explicit?: string): string {
  if (explicit) return explicit
  const hint = getCookie(event, DEVICE_TENANT_COOKIE)
  return hint && SLUG.test(hint) ? hint : useRuntimeConfig().defaultTenantSlug
}

/**
 * Tenant de una petición previa al login desde un aparato ya autorizado. El token del aparato manda:
 *  1. cookie `device` válida y no revocada -> su tenant (autoritativo; `?tenant=` se IGNORA, no da 403,
 *     y si `device_tenant` lo contradice se reescribe);
 *  2. si no, `?tenant=` / `tenant` explícito -> cookie `device_tenant` -> el de por defecto
 *     (el aparato no existe o está revocado: `requireDevice` responde 403 device_not_enrolled).
 * Así los aparatos autorizados antes de que existiera la cookie `device_tenant` caen en SU restaurante.
 */
export async function resolveAuthTenant(event: H3Event, explicit?: string): Promise<{ tenantId: string | null; slug: string }> {
  const hash = deviceTokenHash(event)
  const owned = hash ? await resolveDeviceTenant(hash) : null
  if (owned) {
    if (getCookie(event, DEVICE_TENANT_COOKIE) !== owned.slug) setCookie(event, DEVICE_TENANT_COOKIE, owned.slug, cookieOpts())
    return owned
  }
  const slug = authTenantSlug(event, explicit)
  return { tenantId: await resolveTenantId(slug), slug }
}

/** Dispositivo vigente del tenant o 403 device_not_enrolled (sin revelar nada más) */
export async function requireDevice(event: H3Event, tenantId: string) {
  const hash = deviceTokenHash(event)
  const device = hash ? await withTenant(tenantId, ({ tx }) => findActiveDevice(tx, hash)) : null
  if (!device) throw toHttpError(deviceNotEnrolled())
  return device
}
