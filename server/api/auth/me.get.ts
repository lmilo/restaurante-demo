import { loadAccountStatus } from '../../domain/accountStatus'
import { loadSettings } from '../../domain/menu'
import { DEMO_TENANT_ID } from '../../db/seed'

export default defineStaffHandler(null, async (_event, ctx, auth) => {
  const settings = await loadSettings(ctx)
  const status = await loadAccountStatus(ctx)
  // El guion /demo es solo del bar de demo: la barra y la ruta lo esconden a los demás bares
  return { isDemo: auth.tenantId === DEMO_TENANT_ID, account: { status }, user: { id: auth.userId, tenantId: auth.tenantId, name: auth.name, role: auth.role }, settings }
})
