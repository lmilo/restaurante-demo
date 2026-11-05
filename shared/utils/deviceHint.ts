/**
 * ¿Este navegador es un equipo de algún bar? Lo dice la mera presencia de las cookies de dispositivo
 * (`device_<tenantId>`, la pista `device_tenant` o la única vieja `device`), sin tocar la BD: solo decide si
 * `/` muestra la landing o manda al login. Una cookie de un equipo ya revocado también cuenta: es el error
 * seguro, porque el login le pedirá autorizarse otra vez en lugar de dejarlo en una página de ventas.
 */
const DEVICE_COOKIE = /(?:^|;\s*)device(?:_tenant|_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?=[^;\s]/i

export function hasDeviceCookie(cookieHeader: string | null | undefined): boolean {
  return !!cookieHeader && DEVICE_COOKIE.test(cookieHeader)
}
