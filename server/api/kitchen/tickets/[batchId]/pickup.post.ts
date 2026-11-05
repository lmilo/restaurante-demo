import { z } from 'zod'
import { pickupTicket } from '../../../../domain/kitchen'

const schema = z.object({ stationId: z.uuid().optional() })

/** La mesera recoge el ticket completo en el pase (cocina no toca la pantalla) */
export default defineStaffHandler(['mesero', 'cajero', 'admin'], async (event, ctx) => {
  const { stationId } = await body(event, schema)
  return pickupTicket(ctx, param(event, 'batchId'), stationId)
}, { whileSuspended: true })
