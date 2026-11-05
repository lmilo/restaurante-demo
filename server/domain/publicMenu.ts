import { withTenant } from '../db/tenant'
import { resolveTenantId } from './auth'
import { DomainError } from './errors'
import { assertWritable } from './accountStatus'
import { getMenu, loadSettings, publicLegal } from './menu'

/** Mismo error para slug mal formado, inexistente o con la carta pública apagada: los slugs no se pueden enumerar */
const notFound = () => new DomainError(404, 'not_found', 'Carta no encontrada')

export const UNAVAILABLE_MENU_MESSAGE = 'Esta carta no está disponible por ahora.'

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/

/** Tenant de un slug cuya carta pública está encendida; si no, 404 genérico */
export async function resolvePublicMenuTenant(slug: string): Promise<string> {
  if (!SLUG_RE.test(slug)) throw notFound()
  const tenantId = await resolveTenantId(slug)
  if (!tenantId) throw notFound()
  const enabled = await withTenant(tenantId, async (ctx) => {
    if (!(await loadSettings(ctx)).modules.publicMenu) return false
    // Después del módulo: un bar con la carta apagada sigue dando 404 genérico, no revela su estado de cuenta
    await assertWritable(ctx, { message: UNAVAILABLE_MENU_MESSAGE })
    return true
  })
  if (!enabled) throw notFound()
  return tenantId
}

/** Carta pública sin mesa: la misma proyección pública que la del QR (sin estación, sku ni costos) */
export async function publicMenuBySlug(slug: string, demoMode: boolean) {
  const tenantId = await resolvePublicMenuTenant(slug)
  return withTenant(tenantId, async (ctx) => {
    const menu = await getMenu(ctx, { publicView: true })
    return { ...menu, legal: publicLegal(menu.tenant.tipsEnabled, demoMode) }
  })
}
