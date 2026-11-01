import { z } from 'zod'
import { allDay } from '../../domain/kitchen'

export default defineStaffHandler(null, (event, ctx) => {
  const q = query(event, z.object({ stationId: z.uuid().optional() }))
  return allDay(ctx, q.stationId)
})
