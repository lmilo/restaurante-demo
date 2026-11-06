import { z } from 'zod'
import { reassignStation } from '../../../../domain/admin'

const schema = z.object({ toStationId: z.string().uuid() })

export default defineStaffHandler(['admin'], async (event, ctx) => reassignStation(ctx, param(event, 'id'), (await body(event, schema)).toStationId), { whileSuspended: true })
