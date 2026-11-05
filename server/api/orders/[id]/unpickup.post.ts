import { z } from 'zod'
import { unpickupItems } from '../../../domain/orders'

const schema = z.object({ itemIds: z.array(z.uuid()).min(1).max(100) })

/** Deshace un recogido: el plato vuelve a cocina con su hora original (docs/API.md §5) */
export default defineStaffHandler(['mesero', 'cajero', 'admin'], async (event, ctx) => {
  const { itemIds } = await body(event, schema)
  return unpickupItems(ctx, param(event, 'id'), itemIds)
}, { whileSuspended: true })
