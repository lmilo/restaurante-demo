import { and, desc, eq, exists, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { fiscalDocuments, payments } from '../../../db/schema'

/** Últimos documentos POS; con `sessionId`, solo los de órdenes cobradas en ese turno de caja */
export default defineStaffHandler(['cajero', 'admin'], async (event, ctx) => {
  const q = query(event, z.object({ limit: z.coerce.number().int().min(1).max(100).default(20), sessionId: z.uuid().optional() }))
  const inSession = q.sessionId
    ? exists(
        ctx.tx
          .select({ one: payments.id })
          .from(payments)
          .where(and(eq(payments.orderId, fiscalDocuments.orderId), eq(payments.cashSessionId, q.sessionId), isNull(payments.voidedAt)))
      )
    : undefined
  const rows = await ctx.tx.select().from(fiscalDocuments).where(inSession).orderBy(desc(fiscalDocuments.issuedAt)).limit(q.limit)
  return rows.map((d) => ({ id: d.id, orderId: d.orderId, number: d.number, status: d.status, total: d.payload.total ?? null, issuedAt: d.issuedAt.toISOString() }))
}, { module: 'cashier' })
