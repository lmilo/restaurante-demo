import { loadAccountStatus } from '../../domain/accountStatus'
import { loadSettings } from '../../domain/menu'

export default defineStaffHandler(null, async (_event, ctx, auth) => {
  const settings = await loadSettings(ctx)
  const status = await loadAccountStatus(ctx)
  return { account: { status }, user: { id: auth.userId, tenantId: auth.tenantId, name: auth.name, role: auth.role }, settings }
})
