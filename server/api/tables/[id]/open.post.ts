import { z } from 'zod'
import { openTable } from '../../../domain/tables'

const schema = z.object({ guests: z.number().int().min(1).max(30).nullish(), orderId: z.uuid().optional() })

export default defineStaffHandler(['mesero', 'admin', 'cajero'], async (event, ctx) => {
  return openTable(ctx, param(event, 'id'), await body(event, schema))
})
