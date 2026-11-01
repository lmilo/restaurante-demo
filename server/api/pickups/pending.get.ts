import { z } from 'zod'
import { recallLast } from '../../domain/kitchen'

const schema = z.object({ stationId: z.uuid() })

export default defineStaffHandler(['cocina', 'admin'], async (event, ctx) => {
  const { stationId } = await body(event, schema)
  return recallLast(ctx, stationId)
})
