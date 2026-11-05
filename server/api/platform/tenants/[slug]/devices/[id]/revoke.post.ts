import { inTenant, platformTenantId } from '../../../../../../domain/platform/scope'
import { supportRevokeDevice } from '../../../../../../domain/platform/support'
import { param } from '../../../../../../utils/api'
import { definePlatformHandler, platformSlug } from '../../../../../../utils/platformApi'

export default definePlatformHandler(async (event, { user }) => {
  const id = param(event, 'id')
  const tenantId = await platformTenantId(platformSlug(event))
  return inTenant(tenantId, (ctx) => supportRevokeDevice(ctx, id, user.id))
})
