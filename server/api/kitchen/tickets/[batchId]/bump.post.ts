import { z } from 'zod'
import { bumpTicket } from '../../../../domain/kitchen'

const schema = z.object({ stationId: z.uuid().optional() })

export default defineStaffHandler(['cocina', 'admin'], async (event, ctx) => {
  const { stationId } = await body(event, schema)
  return bumpTicket(ctx, param(event, 'batchId'), stationId)
})
