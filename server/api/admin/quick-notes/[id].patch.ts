import { z } from 'zod'
import { updateQuickNote } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({
  text: z.string().trim().min(1).max(60),
  scope: z.enum(['global', 'category', 'product']),
  categoryId: s.uuid.nullish(),
  productId: s.uuid.nullish(),
  sort: z.number().int().optional(),
  active: z.boolean().optional()
}).partial()

export default defineStaffHandler(['admin'], async (event, ctx) => updateQuickNote(ctx, param(event, 'id'), await body(event, schema)), { whileSuspended: true })
