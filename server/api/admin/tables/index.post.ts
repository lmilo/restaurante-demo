import { z } from 'zod'
import { createTable } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({
  label: z.string().trim().min(1).max(20),
  seats: z.number().int().min(1).max(30).optional(),
  shape: z.enum(['round', 'square', 'rect']).optional(),
  posX: z.number().int().min(0).max(100).optional(),
  posY: z.number().int().min(0).max(100).optional(),
  sort: z.number().int().optional(),
  floorId: s.uuid.optional()
})

export default defineStaffHandler(['admin'], async (event, ctx) => createTable(ctx, await body(event, schema)), { whileSuspended: true })
