import type { H3Event } from 'h3'
import { deviceNotEnrolled } from '../domain/auth'
import { findActiveDevice, sha256 } from '../domain/devices'
import { withTenant } from '../db/tenant'

/** Cookie del dispositivo autorizado: token aleatorio de 32 bytes, en BD solo su sha256 */
export const DEVICE_COOKIE = 'device'
const ONE_YEAR_S = 365 * 24 * 60 * 60

export function deviceTokenHash(event: H3Event): string | null {
  const token = getCookie(event, DEVICE_COOKIE)
  return token && token.length <= 128 ? sha256(token) : null
}

/** Slug del restaurante al que se autorizó el aparato: solo una pista, el token sigue validándose contra ese tenant */
export const DEVICE_TENANT_COOKIE = 'device_tenant'
const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/

export function setDeviceCookie(event: H3Event, token: string, tenantSlug?: string) {
  const opts = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: ONE_YEAR_S } as const
  setCookie(event, DEVICE_COOKIE, token, opts)
  if (tenantSlug) setCookie(event, DEVICE_TENANT_COOKIE, tenantSlug, opts)
}

/**
 * Tenant de una petición previa al login: `?tenant=` / `tenant` explícito, si no el del aparato
 * autorizado (cookie `device_tenant`), si no el de por defecto. Un aparato de otro tenant igual
 * recibe 403 en `requireDevice`.
 */
export function authTenantSlug(event: H3Event, explicit?: string): string {
  if (explicit) return explicit
  const hint = getCookie(event, DEVICE_TENANT_COOKIE)
  return hint && SLUG.test(hint) ? hint : useRuntimeConfig().defaultTenantSlug
}

/** Dispositivo vigente del tenant o 403 device_not_enrolled (sin revelar nada más) */
export async function requireDevice(event: H3Event, tenantId: string) {
  const hash = deviceTokenHash(event)
  const device = hash ? await withTenant(tenantId, ({ tx }) => findActiveDevice(tx, hash)) : null
  if (!device) throw toHttpError(deviceNotEnrolled())
  return device
}
