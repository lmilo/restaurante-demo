import { z } from 'zod'
import { createModifierGroup } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({
  name: z.string().trim().min(1).max(60),
  minSelect: z.number().int().min(0).max(20),
  maxSelect: z.number().int().min(1).max(20),
  sort: z.number().int().optional(),
  modifiers: z.array(z.object({ name: z.string().trim().min(1).max(60), priceDelta: z.number().int().min(-1_000_000).max(1_000_000).optional() })).max(30).optional()
})

export default defineStaffHandler(['admin'], async (event, ctx) => createModifierGroup(ctx, await body(event, schema)), { whileSuspended: true })
