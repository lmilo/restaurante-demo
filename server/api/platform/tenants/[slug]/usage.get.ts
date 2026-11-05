import { z } from 'zod'
import { platformTenantId, inTenant } from '../../../../domain/platform/scope'
import { weeklyUsage } from '../../../../domain/platform/usage'
import { query } from '../../../../utils/api'
import { definePlatformHandler, platformSlug } from '../../../../utils/platformApi'

const schema = z.object({ weeks: z.coerce.number().int().min(1).max(26).default(8) })

export default definePlatformHandler(async (event) => {
  const { weeks } = query(event, schema)
  const tenantId = await platformTenantId(platformSlug(event))
  return { weeks: await inTenant(tenantId, (ctx) => weeklyUsage(ctx, weeks)) }
})
