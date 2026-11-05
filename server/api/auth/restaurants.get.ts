import { withTenant } from '../../db/tenant'
import { loadSettings } from '../../domain/menu'

/**
 * Restaurantes donde ESTE navegador tiene un dispositivo vigente (para «Cambiar de restaurante»).
 * Solo slug y nombre, y solo de los tenants cuyas cookies de este navegador siguen válidas.
 */
export default defineEventHandler(async (event) => {
  const valid = await validDevices(event)
  const restaurants = await Promise.all(
    valid.map(async (v) => ({ slug: v.slug, name: (await withTenant(v.tenantId, (ctx) => loadSettings(ctx))).brand.name }))
  )
  return { restaurants: restaurants.sort((a, b) => a.name.localeCompare(b.name)) }
})
