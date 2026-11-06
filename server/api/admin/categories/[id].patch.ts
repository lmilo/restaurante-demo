import { z } from 'zod'
import { updateCategory } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({ name: z.string().trim().min(1).max(60).optional(), sort: z.number().int().optional(), defaultStationId: s.uuid.nullish(), active: z.boolean().optional() })

export default defineStaffHandler(['admin'], async (event, ctx) => updateCategory(ctx, param(event, 'id'), await body(event, schema)), { whileSuspended: true })
