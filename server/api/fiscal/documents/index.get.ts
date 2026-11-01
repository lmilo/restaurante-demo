import { desc } from 'drizzle-orm'
import { z } from 'zod'
import { fiscalDocuments } from '../../../db/schema'

export default defineStaffHandler(['cajero', 'admin'], async (event, ctx) => {
  const q = query(event, z.object({ limit: z.coerce.number().int().min(1).max(100).default(20) }))
  const rows = await ctx.tx.select().from(fiscalDocuments).orderBy(desc(fiscalDocuments.issuedAt)).limit(q.limit)
  return rows.map((d) => ({ id: d.id, orderId: d.orderId, number: d.number, status: d.status, total: (d.payload as { total?: number }).total ?? null, issuedAt: d.issuedAt.toISOString() }))
})
