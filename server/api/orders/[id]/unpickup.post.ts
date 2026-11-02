import { and, eq, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { CH } from '../../../domain/channels'
import { conflict } from '../../../domain/errors'
import { assertOpen, getOrderView, lockOrder } from '../../../domain/orders'
import { orderItems, orders } from '../../../db/schema'

const schema = z.object({ itemIds: z.array(z.uuid()).min(1).max(100) })

/**
 * Deshace un "recogido" (picked_up → sent): el plato vuelve a su ticket con su hora original.
 * Lo usa el "Deshacer" de la app de mesera tras un toque equivocado.
 */
export default defineStaffHandler(['mesero', 'cajero', 'admin'], async (event, ctx) => {
  const { itemIds } = await body(event, schema)
  const orderId = param(event, 'id')
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  const rows = await ctx.tx.select().from(orderItems).where(and(eq(orderItems.orderId, orderId), inArray(orderItems.id, itemIds)))
  for (const r of rows) {
    if (r.status !== 'picked_up') throw conflict('invalid_transition', `No se puede deshacer un ítem en estado ${r.status}`, { itemId: r.id, from: r.status })
  }
  const restored = await ctx.tx
    .update(orderItems)
    .set({ status: 'sent', pickedUpAt: null })
    .where(and(eq(orderItems.orderId, orderId), eq(orderItems.status, 'picked_up'), inArray(orderItems.id, itemIds)))
    .returning()
  if (restored.length) {
    await ctx.tx.update(orders).set({ version: sql`${orders.version} + 1` }).where(eq(orders.id, orderId))
    ctx.emit({
      type: 'order.updated',
      orderId,
      channels: [CH.waiter, CH.cashier, 'kitchen'],
      payload: { orderId, fields: ['items'], itemIds: restored.map((i) => i.id) }
    })
  }
  return { orderId, itemIds: restored.map((i) => i.id), order: await getOrderView(ctx, orderId) }
})
