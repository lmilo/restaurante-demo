import { z } from 'zod'
import { withTenant } from '../../db/tenant'
import { loadSettings } from '../../domain/menu'

/** Marca pública del tenant (nombre, logo, colores) para pintar el login antes de tener sesión */
export default defineEventHandler(async (event) => {
  const q = query(event, z.object({ tenant: z.string().min(1).max(60).optional() }))
  // La del `?tenant=`; sin él, la del último restaurante usado por este navegador o la de por defecto.
  // Aunque falte autorizar el aparato, la marca es pública: el login muestra en cuál va a entrar.
  const { tenantId } = await resolveAuthTenant(event, q.tenant)
  if (!tenantId) throw createError({ statusCode: 404, statusMessage: 'tenant_not_found', message: 'Restaurante no encontrado', data: { code: 'tenant_not_found' } })
  const settings = await withTenant(tenantId, (ctx) => loadSettings(ctx))
  return { brand: settings.brand }
})
