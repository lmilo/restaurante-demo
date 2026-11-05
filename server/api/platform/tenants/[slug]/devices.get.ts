import { inTenant, platformTenantId } from '../../../../domain/platform/scope'
import { supportListDevices } from '../../../../domain/platform/support'
import { definePlatformHandler, platformSlug } from '../../../../utils/platformApi'

export default definePlatformHandler(async (event) => {
  const tenantId = await platformTenantId(platformSlug(event))
  return inTenant(tenantId, (ctx) => supportListDevices(ctx))
})
