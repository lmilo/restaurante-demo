import { z } from 'zod'
import { withIdempotency } from '../../../domain/idempotency'
import { addItems, sendOrder } from '../../../domain/orders'
import { newItem } from '../../../utils/schemas'

const schema = z.object({
  /** Opcional: agrega y envía en una sola operación (útil para la cola offline) */
  items: z.array(newItem).max(50).optional(),
  /** Solo estos borradores; por defecto, todos (con `items`, solo los recién agregados más estos) */
  itemIds: z.array(z.uuid()).max(100).optional(),
  /** Cursos que quedan retenidos hasta "fire" */
  holdCourses: z.array(z.number().int().min(1).max(5)).max(5).optional()
})

export default defineStaffHandler(['mesero', 'admin', 'cajero'], async (event, ctx) => {
  const orderId = param(event, 'id')
  const input = await body(event, schema)
  const { result, replayed } = await withIdempotency(ctx, idempotencyKey(event), `send:${orderId}`, input, async () => {
    let itemIds = input.itemIds
    if (input.items?.length) {
      const added = await addItems(ctx, orderId, input.items)
      // Solo lo que llegó en esta petición (más itemIds explícitos): los borradores de otro dispositivo no se envían
      itemIds = [...(itemIds ?? []), ...added.itemIds, ...added.skipped]
    }
    return sendOrder(ctx, orderId, { itemIds, holdCourses: input.holdCourses })
  })
  if (replayed) setHeader(event, 'Idempotent-Replayed', 'true')
  return { ...result, replayed }
})
