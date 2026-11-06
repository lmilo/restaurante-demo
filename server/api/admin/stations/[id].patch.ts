import { z } from 'zod'
import { updateStation } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({ name: z.string().trim().min(1).max(60).optional(), sort: z.number().int().optional() })

export default defineStaffHandler(['admin'], async (event, ctx) => updateStation(ctx, param(event, 'id'), await body(event, schema)), { whileSuspended: true })
