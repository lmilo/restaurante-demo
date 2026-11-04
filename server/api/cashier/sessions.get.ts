import { z } from 'zod'
import { listSessions } from '../../domain/cashier'

export default defineStaffHandler(['cajero', 'admin'], (event, ctx) => {
  const q = query(event, z.object({ limit: z.coerce.number().int().min(1).max(60).default(10) }))
  return listSessions(ctx, q.limit)
}, { module: 'cashier' })
