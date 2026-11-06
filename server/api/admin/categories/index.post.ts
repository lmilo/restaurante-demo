import { z } from 'zod'
import { createCategory } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({ name: z.string().trim().min(1).max(60), sort: z.number().int().optional(), defaultStationId: s.uuid.nullish() })

export default defineStaffHandler(['admin'], async (event, ctx) => createCategory(ctx, await body(event, schema)), { whileSuspended: true })
