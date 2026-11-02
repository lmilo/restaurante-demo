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

export function setDeviceCookie(event: H3Event, token: string) {
  setCookie(event, DEVICE_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: ONE_YEAR_S
  })
}

/** Dispositivo vigente del tenant o 403 device_not_enrolled (sin revelar nada más) */
export async function requireDevice(event: H3Event, tenantId: string) {
  const hash = deviceTokenHash(event)
  const device = hash ? await withTenant(tenantId, ({ tx }) => findActiveDevice(tx, hash)) : null
  if (!device) throw toHttpError(deviceNotEnrolled())
  return device
}
