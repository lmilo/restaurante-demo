import { z } from 'zod'
import { restock } from '../../../domain/menu'

const schema = z.object({ portions: z.number().int().min(0).max(10000).nullable().optional() })

export default defineStaffHandler(['mesero', 'cajero', 'admin'], async (event, ctx) => {
  const { portions } = await body(event, schema)
  return restock(ctx, param(event, 'id'), portions)
})
