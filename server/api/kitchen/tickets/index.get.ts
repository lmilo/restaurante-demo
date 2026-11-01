import { z } from 'zod'
import { getTickets } from '../../../domain/kitchen'

export default defineStaffHandler(null, (event, ctx) => {
  const q = query(event, z.object({ stationId: z.uuid().optional() }))
  return getTickets(ctx, q.stationId)
})
