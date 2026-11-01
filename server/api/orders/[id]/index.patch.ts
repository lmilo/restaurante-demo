import { z } from 'zod'
import { updateOrder } from '../../../domain/orders'

const schema = z.object({
  /** Nota general de la orden ("cliente con afán"); null la quita */
  note: z.string().trim().max(200).nullable().optional(),
  guests: z.number().int().min(1).max(30).nullable().optional()
})

export default defineStaffHandler(['mesero', 'admin', 'cajero'], async (event, ctx) => updateOrder(ctx, param(event, 'id'), await body(event, schema)))
