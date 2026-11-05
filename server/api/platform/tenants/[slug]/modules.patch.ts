import { z } from 'zod'
import { changeModules } from '../../../../domain/platform/modules'
import { inTenant, platformTenantId } from '../../../../domain/platform/scope'
import { DomainError } from '../../../../domain/errors'
import { body } from '../../../../utils/api'
import { definePlatformHandler, platformSlug } from '../../../../utils/platformApi'

const schema = z.object({ cashier: z.boolean().optional(), qrOrdering: z.boolean().optional(), publicMenu: z.boolean().optional() })

export default definePlatformHandler(async (event, { user }) => {
  const patch = await body(event, schema)
  if (Object.values(patch).every((v) => v === undefined)) throw new DomainError(400, 'empty_patch', 'No hay cambios para guardar')
  const tenantId = await platformTenantId(platformSlug(event))
  const settings = await inTenant(tenantId, (ctx) => changeModules(ctx, patch, user.id))
  return { modules: settings.settings.modules }
})
