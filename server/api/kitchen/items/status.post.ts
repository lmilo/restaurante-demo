import { z } from 'zod'
import { transitionItems } from '../../../domain/kitchen'

const schema = z.object({ itemIds: z.array(z.uuid()).min(1).max(100), status: z.enum(['preparing', 'ready']) })

export default defineStaffHandler(['cocina', 'admin'], async (event, ctx) => {
  const input = await body(event, schema)
  return transitionItems(ctx, input.itemIds, input.status)
})
