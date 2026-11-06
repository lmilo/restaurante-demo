import { z } from 'zod'
import { usePlatformDb } from '../../db/client'
import { addPrice } from '../../domain/platform/prices'
import { PRICE_ITEMS } from '../../domain/platform/pricing'
import { body } from '../../utils/api'
import { isoDate } from '../../utils/schemas'
import { definePlatformHandler } from '../../utils/platformApi'

const schema = z.object({
  item: z.enum(PRICE_ITEMS),
  amount: z.number().int().min(0).max(100_000_000),
  effectiveFrom: isoDate()
})

export default definePlatformHandler(async (event, { user }) => addPrice(usePlatformDb(), await body(event, schema), user.id))
