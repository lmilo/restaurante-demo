import { z } from 'zod'
import { pickupItems } from '../../../domain/orders'

const schema = z.object({ itemIds: z.array(z.uuid()).min(1).max(100).optional() })

/** La mesera marca recogidos ítems sueltos (o todo lo enviado si no hay lista) */
export default defineStaffHandler(['mesero', 'cajero', 'admin'], async (event, ctx) => {
  const { itemIds } = await body(event, schema)
  return pickupItems(ctx, param(event, 'id'), itemIds)
}, { whileSuspended: true })
