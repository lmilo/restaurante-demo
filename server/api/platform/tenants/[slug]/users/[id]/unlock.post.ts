import { inTenant, platformTenantId } from '../../../../../../domain/platform/scope'
import { supportUnlockUser } from '../../../../../../domain/platform/support'
import { param } from '../../../../../../utils/api'
import { definePlatformHandler, platformSlug } from '../../../../../../utils/platformApi'

export default definePlatformHandler(async (event, { user }) => {
  const id = param(event, 'id')
  const tenantId = await platformTenantId(platformSlug(event))
  return inTenant(tenantId, (ctx) => supportUnlockUser(ctx, id, user.id))
})
