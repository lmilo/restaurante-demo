import { z } from 'zod'
import { chargeOrder } from '../../../../domain/cashier'
import { withIdempotency } from '../../../../domain/idempotency'
import { money, paymentMethod, positiveMoney } from '../../../../utils/schemas'

const split = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('full') }),
  z.object({ kind: z.literal('seat'), seat: z.number().int().min(1).max(30).nullable() }),
  z.object({ kind: z.literal('items'), itemIds: z.array(z.uuid()).min(1).max(100) }),
  z.object({ kind: z.literal('equal'), parts: z.number().int().min(2).max(20) })
])

const schema = z.object({
  split: split.default({ kind: 'full' }),
  tenders: z
    .array(
      z.object({
        method: paymentMethod,
        amount: positiveMoney,
        tip: money.optional(),
        received: money.nullish(),
        reference: z.string().trim().max(80).nullish()
      })
    )
    .min(1)
    .max(6)
})

export default defineStaffHandler(['cajero', 'admin'], async (event, ctx) => {
  const orderId = param(event, 'id')
  const input = await body(event, schema)
  const { result, replayed } = await withIdempotency(ctx, idempotencyKey(event), `charge:${orderId}`, input, () =>
    chargeOrder(ctx, orderId, input)
  )
  if (replayed) setHeader(event, 'Idempotent-Replayed', 'true')
  return { ...result, replayed }
}, { module: 'cashier', whileSuspended: true })
