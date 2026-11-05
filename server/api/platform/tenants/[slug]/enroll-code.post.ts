import { z } from 'zod'
import { inTenant, platformTenantId } from '../../../../domain/platform/scope'
import { supportEnrollCode } from '../../../../domain/platform/support'
import { body } from '../../../../utils/api'
import { definePlatformHandler, platformSlug } from '../../../../utils/platformApi'

const schema = z.object({ name: z.string().trim().min(1).max(60) })

export default definePlatformHandler(async (event, { user }) => {
  const { name } = await body(event, schema)
  const tenantId = await platformTenantId(platformSlug(event))
  // El origen de la petición (no localhost): el enlace tiene que abrir desde el celular del bar
  const origin = getRequestURL(event).origin
  return inTenant(tenantId, (ctx) => supportEnrollCode(ctx, { name, actorId: user.id }, origin))
})
