import { regenerateActivation } from '../../../../domain/platform/onboarding'
import { inTenant, platformTenantId } from '../../../../domain/platform/scope'
import { definePlatformHandler, platformSlug } from '../../../../utils/platformApi'

/** Enlace de activación nuevo (invalida el anterior); solo mientras el bar no tenga administrador */
export default definePlatformHandler(async (event, { user }) => {
  const tenantId = await platformTenantId(platformSlug(event))
  return inTenant(tenantId, (ctx) => regenerateActivation(ctx, user.id, getRequestURL(event).origin))
})
