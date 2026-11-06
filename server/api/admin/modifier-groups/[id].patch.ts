import { z } from 'zod'
import { updateModifierGroup } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({ name: z.string().trim().min(1).max(60).optional(), minSelect: z.number().int().min(0).max(20).optional(), maxSelect: z.number().int().min(1).max(20).optional(), sort: z.number().int().optional(), active: z.boolean().optional() })

export default defineStaffHandler(['admin'], async (event, ctx) => updateModifierGroup(ctx, param(event, 'id'), await body(event, schema)), { whileSuspended: true })
