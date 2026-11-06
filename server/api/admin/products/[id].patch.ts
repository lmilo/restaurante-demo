import { z } from 'zod'
import { updateProduct } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({
  categoryId: s.uuid,
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).nullish(),
  allergens: z.array(z.string().trim().min(1).max(30)).max(15).optional(),
  price: s.positiveMoney,
  taxCode: z.enum(['INC8', 'IVA19', 'EXCL']).optional(),
  stationId: s.uuid.nullish(),
  imageUrl: s.assetUrl.nullish(),
  sort: z.number().int().optional(),
  sku: z.string().trim().max(30).nullish(),
  isAvailable: z.boolean().optional(),
  portionsLeft: z.number().int().min(0).max(10000).nullish(),
  isDaily: z.boolean().optional(),
  modifierGroupIds: z.array(s.uuid).max(20).optional()
}).partial()

export default defineStaffHandler(['admin'], async (event, ctx) => updateProduct(ctx, param(event, 'id'), await body(event, schema)), { whileSuspended: true })
