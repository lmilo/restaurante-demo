import { z } from 'zod'
import { voidItem } from '../../../../../domain/orders'
import { reason } from '../../../../../utils/schemas'

const schema = z.object({ reason })

export default defineStaffHandler(['mesero', 'admin', 'cajero'], async (event, ctx) => {
  const input = await body(event, schema)
  return voidItem(ctx, param(event, 'id'), param(event, 'itemId'), input.reason)
})
