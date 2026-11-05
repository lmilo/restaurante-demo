import { z } from 'zod'
import { usePlatformDb } from '../../db/client'
import { listDevicesOverview } from '../../domain/platform/devices'
import { query } from '../../utils/api'
import { definePlatformHandler } from '../../utils/platformApi'
import { SLUG_RE } from '../../domain/platform/scope'

const schema = z.object({ tenant: z.string().regex(SLUG_RE).optional(), stale: z.enum(['1', '0']).optional() })

export default definePlatformHandler(async (event) => {
  const q = query(event, schema)
  return listDevicesOverview(usePlatformDb(), { tenant: q.tenant, stale: q.stale === '1' })
})
