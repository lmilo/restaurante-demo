import { z } from 'zod'
import { listStations } from '../../domain/kitchen'

// `?include=inactive`: los tableros históricos resuelven el nombre de estaciones ya desactivadas
export default defineStaffHandler(null, (event, ctx) => {
  const q = query(event, z.object({ include: z.literal('inactive').optional() }))
  return listStations(ctx, { includeInactive: q.include === 'inactive' })
})
