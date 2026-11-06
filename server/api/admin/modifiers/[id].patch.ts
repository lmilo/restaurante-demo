import { z } from 'zod'
import { updateModifier } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({ name: z.string().trim().min(1).max(60).optional(), priceDelta: z.number().int().min(-1_000_000).max(1_000_000).optional(), sort: z.number().int().optional(), active: z.boolean().optional() })

export default defineStaffHandler(['admin'], async (event, ctx) => updateModifier(ctx, param(event, 'id'), await body(event, schema)), { whileSuspended: true })
