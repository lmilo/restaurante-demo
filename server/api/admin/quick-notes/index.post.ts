import { z } from 'zod'
import { createQuickNote } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({
  text: z.string().trim().min(1).max(60),
  scope: z.enum(['global', 'category', 'product']),
  categoryId: s.uuid.nullish(),
  productId: s.uuid.nullish(),
  sort: z.number().int().optional(),
  active: z.boolean().optional()
})

export default defineStaffHandler(['admin'], async (event, ctx) => createQuickNote(ctx, await body(event, schema)), { whileSuspended: true })
