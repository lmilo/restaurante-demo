import { z } from 'zod'
import { createModifier } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({ groupId: s.uuid, name: z.string().trim().min(1).max(60), priceDelta: z.number().int().min(-1_000_000).max(1_000_000).optional(), sort: z.number().int().optional() })

export default defineStaffHandler(['admin'], async (event, ctx) => createModifier(ctx, await body(event, schema)), { whileSuspended: true })
