import { z } from 'zod'
import { withIdempotency } from '../../../../domain/idempotency'
import { addItems } from '../../../../domain/orders'
import { newItem } from '../../../../utils/schemas'

const schema = z.object({ items: z.array(newItem).min(1).max(50) })

export default defineStaffHandler(['mesero', 'admin', 'cajero'], async (event, ctx) => {
  const orderId = param(event, 'id')
  const input = await body(event, schema)
  const { result, replayed } = await withIdempotency(ctx, idempotencyKey(event), `items:${orderId}`, input, () =>
    addItems(ctx, orderId, input.items)
  )
  if (replayed) setHeader(event, 'Idempotent-Replayed', 'true')
  return result
})
