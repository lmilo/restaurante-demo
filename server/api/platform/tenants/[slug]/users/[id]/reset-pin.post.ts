import { inTenant, platformTenantId } from '../../../../../../domain/platform/scope'
import { resetAdminPin } from '../../../../../../domain/platform/support'
import { param } from '../../../../../../utils/api'
import { definePlatformHandler, platformSlug } from '../../../../../../utils/platformApi'

/** El PIN nuevo se muestra una sola vez en esta respuesta: no se guarda en claro ni va a la auditoría */
export default definePlatformHandler(async (event, { user }) => {
  const id = param(event, 'id')
  const tenantId = await platformTenantId(platformSlug(event))
  return inTenant(tenantId, (ctx) => resetAdminPin(ctx, id, user.id))
})
