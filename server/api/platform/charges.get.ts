import { z } from 'zod'
import { usePlatformDb } from '../../db/client'
import { generableMonths, listCharges, listFreeBars, previewCharges } from '../../domain/platform/charges'
import { priceDateKey } from '../../domain/platform/pricing'
import { query } from '../../utils/api'
import { isoMonth } from '../../utils/schemas'
import { definePlatformHandler } from '../../utils/platformApi'

const schema = z.object({ month: isoMonth().optional() })

/** Solo lectura: lo que falta por cobrar sale en `planned` (calculado, sin guardar) hasta que el proveedor lo genera */
export default definePlatformHandler(async (event) => {
  const now = new Date()
  const month = query(event, schema).month ?? priceDateKey(now).slice(0, 7)
  const db = usePlatformDb()
  const [charges, planned, freeBars] = await Promise.all([listCharges(db, month, now), previewCharges(db, month, now), listFreeBars(db, month)])
  const months = generableMonths(now)
  return { month, charges, planned, freeBars, canGenerate: months.includes(month), generableMonths: months }
})
