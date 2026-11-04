import { z } from 'zod'
import { dashboardCompare } from '../../domain/dashboard'

export default defineStaffHandler(['admin'], (event, ctx) => {
  const q = query(event, z.object({ days: z.enum(['7', '30']).default('7') }))
  return dashboardCompare(ctx, Number(q.days) as 7 | 30)
}, { module: 'cashier' })
