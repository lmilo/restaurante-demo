import { z } from 'zod'
import { withTenant } from '../../db/tenant'
import { loadSettings } from '../../domain/menu'

/** Marca pública del tenant (nombre, logo, colores) para pintar el login antes de tener sesión */
export default defineEventHandler(async (event) => {
  const q = query(event, z.object({ tenant: z.string().min(1).max(60).optional() }))
  // La del `?tenant=`; sin él, solo la del restaurante donde este navegador ya tiene un equipo vigente.
  // Aunque falte autorizar el aparato, con `?tenant=` la marca es pública: el login muestra en cuál va a entrar.
  // Sin `?tenant=` y sin equipo vigente no hay bar resuelto: nunca se cae en el de por defecto (sería la marca de Comal Azul ante un desconocido).
  const { tenantId, barResolved } = await resolveAuthTenant(event, q.tenant)
  if (!tenantId || !barResolved) throw createError({ statusCode: 404, statusMessage: 'tenant_not_found', message: 'Restaurante no encontrado', data: { code: 'tenant_not_found' } })
  const settings = await withTenant(tenantId, (ctx) => loadSettings(ctx))
  return { brand: settings.brand }
})
