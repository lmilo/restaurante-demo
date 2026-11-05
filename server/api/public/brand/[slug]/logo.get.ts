import { withTenant } from '../../../../db/tenant'
import { readLogo } from '../../../../domain/brandLogo'
import { resolveTenantId } from '../../../../domain/auth'

const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/

/**
 * Logo subido del bar, público (lo pintan el login y la carta QR antes de tener sesión).
 * La clave del objeto sale de `settings.brand.logoUrl` del tenant del slug: nada de la URL llega al almacenamiento.
 * El `?v=` del logoUrl cambia con cada subida, así que el caché inmutable es seguro.
 */
export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug') ?? ''
  const tenantId = SLUG.test(slug) ? await resolveTenantId(slug) : null
  const logo = tenantId ? await withTenant(tenantId, (ctx) => readLogo(ctx)) : null
  if (!logo) throw createError({ statusCode: 404, statusMessage: 'not_found', message: 'Logo no encontrado', data: { code: 'not_found' } })
  setResponseHeaders(event, {
    'Content-Type': 'image/webp',
    'Content-Length': String(logo.size),
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'"
  })
  return logo.body
})
