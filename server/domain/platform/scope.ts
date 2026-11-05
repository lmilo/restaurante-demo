import { usePlatformDb } from '../../db/client'
import { withTenant, type TenantCtx } from '../../db/tenant'
import { resolveTenantId } from '../auth'
import { DomainError } from '../errors'

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,40}$/

/** El slug de la URL → id del bar, o 404 `tenant_not_found` */
export async function platformTenantId(slug: string): Promise<string> {
  if (!SLUG_RE.test(slug)) throw new DomainError(400, 'invalid_slug', 'El identificador del restaurante no es válido')
  const id = await resolveTenantId(slug, usePlatformDb())
  if (!id) throw new DomainError(404, 'tenant_not_found', 'Restaurante no encontrado')
  return id
}

/** Lo que toca UN bar corre con su tenant fijado (RLS) y con el rol de plataforma. Sin actor de restaurante: el actor va a la auditoría. */
export function inTenant<T>(tenantId: string, fn: (ctx: TenantCtx) => Promise<T>): Promise<T> {
  return withTenant(tenantId, fn, { db: usePlatformDb(), actorId: null })
}
