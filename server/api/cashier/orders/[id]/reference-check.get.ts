import { z } from 'zod'
import { checkReference } from '../../../../domain/cashier'
import { paymentMethod } from '../../../../utils/schemas'

export default defineStaffHandler(['cajero', 'admin'], async (event, ctx) => {
  const q = query(event, z.object({ method: paymentMethod, reference: z.string().trim().min(1).max(80) }))
  return checkReference(ctx, q.method, q.reference, param(event, 'id'))
}, { module: 'cashier' })
