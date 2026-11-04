import { z } from 'zod'
import { dashboardHourly } from '../../domain/dashboard'

/** Promedio por hora de los días anteriores, para la curva comparativa (docs/API.md §9) */
export default defineStaffHandler(['admin'], (event, ctx) => {
  const q = query(event, z.object({ days: z.enum(['7', '30']).default('7') }))
  return dashboardHourly(ctx, Number(q.days) as 7 | 30)
}, { module: 'cashier' })
