import { z } from 'zod'
import { usePlatformDb } from '../../db/client'
import { listAudit } from '../../domain/platform/audit'
import { SLUG_RE } from '../../domain/platform/scope'
import { query } from '../../utils/api'
import { definePlatformHandler } from '../../utils/platformApi'

const schema = z.object({ tenant: z.string().regex(SLUG_RE).optional(), limit: z.coerce.number().int().min(1).max(200).default(50) })

export default definePlatformHandler(async (event) => {
  const q = query(event, schema)
  return listAudit(usePlatformDb(), q)
})
