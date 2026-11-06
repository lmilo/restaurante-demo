import { z } from 'zod'
import { usePlatformDb } from '../../db/client'
import { ensureCharges, listCharges, listFreeBars } from '../../domain/platform/charges'
import { priceDateKey } from '../../domain/platform/pricing'
import { query } from '../../utils/api'
import { isoMonth } from '../../utils/schemas'
import { definePlatformHandler } from '../../utils/platformApi'

const schema = z.object({ month: isoMonth().optional() })

export default definePlatformHandler(async (event) => {
  const now = new Date()
  const month = query(event, schema).month ?? priceDateKey(now).slice(0, 7)
  const db = usePlatformDb()
  await ensureCharges(db, month, now)
  return { month, charges: await listCharges(db, month, now), freeBars: await listFreeBars(db, month) }
})
