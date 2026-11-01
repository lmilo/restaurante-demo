import { z } from 'zod'
import { createOrder } from '../../domain/orders'

const schema = z.object({
  id: z.uuid().optional(),
  channel: z.enum(['mesa', 'llevar']),
  tableId: z.uuid().nullish(),
  guests: z.number().int().min(1).max(30).nullish(),
  notes: z.string().trim().max(200).nullish()
})

export default defineStaffHandler(['mesero', 'admin', 'cajero'], async (event, ctx) => createOrder(ctx, await body(event, schema)))
