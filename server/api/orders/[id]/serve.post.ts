import { z } from 'zod'
import { serveItems } from '../../../domain/orders'

const schema = z.object({ itemIds: z.array(z.uuid()).max(100).optional() })

export default defineStaffHandler(['mesero', 'admin', 'cajero'], async (event, ctx) => {
  const { itemIds } = await body(event, schema)
  return serveItems(ctx, param(event, 'id'), itemIds)
})
