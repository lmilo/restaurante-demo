import { z } from 'zod'
import { setPortions } from '../../../domain/menu'

const schema = z.object({ portions: z.number().int().min(0).max(10000).nullable() })

export default defineStaffHandler(['mesero', 'cajero', 'admin'], async (event, ctx) => {
  const { portions } = await body(event, schema)
  return setPortions(ctx, param(event, 'id'), portions)
})
