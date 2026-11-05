import { z } from 'zod'
import { usePlatformDb } from '../../db/client'
import { ensureCharges, listCharges, listFreeBars } from '../../domain/platform/charges'
import { priceDateKey } from '../../domain/platform/pricing'
import { query } from '../../utils/api'
import { definePlatformHandler } from '../../utils/platformApi'

const schema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Usa el formato AAAA-MM').optional() })

export default definePlatformHandler(async (event) => {
  const now = new Date()
  const month = query(event, schema).month ?? priceDateKey(now).slice(0, 7)
  const db = usePlatformDb()
  await ensureCharges(db, month, now)
  return { month, charges: await listCharges(db, month, now), freeBars: await listFreeBars(db, month) }
})
