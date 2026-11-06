/**
 * Decisión pura (sin Nitro ni BD) de a qué restaurante apunta una petición previa al login.
 * Un navegador puede estar autorizado en varios restaurantes: hay una cookie `device_<tenantId>`
 * por tenant, más la cookie única `device` de antes (se sigue aceptando y se migra al usarla).
 */

export const LEGACY_DEVICE_COOKIE = 'device'
const COOKIE_PREFIX = 'device_'
const TENANT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Nombre de la cookie de dispositivo de un tenant (por id: la sesión solo conoce el id, no el slug) */
export const deviceCookieName = (tenantId: string) => `${COOKIE_PREFIX}${tenantId}`

/** Tenant id que declara el nombre de una cookie `device_<id>`; null para cualquier otra (incluida `device_tenant`) */
export function tenantIdOfDeviceCookie(name: string): string | null {
  if (!name.startsWith(COOKIE_PREFIX)) return null
  const id = name.slice(COOKIE_PREFIX.length)
  return TENANT_ID.test(id) ? id.toLowerCase() : null
}

/**
 * Token de dispositivo que vale para ESTE tenant: solo su cookie (o la única vieja, que la BD
 * contrastará con el tenant). La cookie de otro tenant nunca se considera.
 */
export function deviceTokenFor(tenantId: string, cookies: Record<string, string | undefined>): string | null {
  return cookies[deviceCookieName(tenantId)] || cookies[LEGACY_DEVICE_COOKIE] || null
}

export interface ValidDevice {
  tenantId: string
  slug: string
}

export type TenantDecision = { kind: 'use'; slug: string } | { kind: 'enroll'; slug: string }

/**
 * ¿La petición resolvió un bar de verdad para pintar su marca? Con `?tenant=` sí (la marca es pública);
 * sin él, solo si este navegador tiene un equipo vigente. El `enroll` sin `?tenant=` cae en el de por defecto
 * solo para autorizar un equipo: ese bar no se «resolvió», así que nadie ve su marca.
 */
export const barResolved = (explicit: string | undefined, d: TenantDecision): boolean => !!explicit || d.kind === 'use'

/**
 * - `?tenant=` explícito: ese tenant si el navegador tiene dispositivo válido ahí; si no, `enroll`
 *   (jamás cae en otro tenant).
 * - sin `?tenant=`: el último usado (`device_tenant`) si sigue válido, si no el único con dispositivo
 *   válido, si no el de por defecto (si es válido o no hay ninguno: `enroll` en el de por defecto).
 */
export function decideAuthTenant(i: { explicit?: string; last?: string | null; valid: ValidDevice[]; defaultSlug: string }): TenantDecision {
  const has = (slug: string) => i.valid.some((v) => v.slug === slug)
  if (i.explicit) return { kind: has(i.explicit) ? 'use' : 'enroll', slug: i.explicit }
  if (i.last && has(i.last)) return { kind: 'use', slug: i.last }
  if (i.valid.length === 1) return { kind: 'use', slug: i.valid[0]!.slug }
  if (has(i.defaultSlug)) return { kind: 'use', slug: i.defaultSlug }
  if (i.valid.length > 1) return { kind: 'use', slug: [...i.valid].sort((a, b) => a.slug.localeCompare(b.slug))[0]!.slug }
  return { kind: 'enroll', slug: i.defaultSlug }
}
