import { z } from 'zod'
import { usePlatformDb } from '../../../../db/client'
import { revokeDeviceOfTenant } from '../../../../domain/platform/devices'
import { SLUG_RE } from '../../../../domain/platform/scope'
import { body, param } from '../../../../utils/api'
import { definePlatformHandler } from '../../../../utils/platformApi'

const schema = z.object({ tenantSlug: z.string().regex(SLUG_RE) })

export default definePlatformHandler(async (event, { user }) => {
  const id = param(event, 'id')
  const { tenantSlug } = await body(event, schema)
  return revokeDeviceOfTenant(id, tenantSlug, user.id, usePlatformDb())
})
