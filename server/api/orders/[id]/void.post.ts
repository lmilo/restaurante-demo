import { z } from 'zod'
import { voidOrder } from '../../../domain/orders'
import { reason } from '../../../utils/schemas'

const schema = z.object({ reason })

export default defineStaffHandler(['admin', 'cajero'], async (event, ctx) => {
  const input = await body(event, schema)
  return voidOrder(ctx, param(event, 'id'), input.reason)
}, { whileSuspended: true })
