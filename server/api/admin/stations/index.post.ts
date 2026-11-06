import { z } from 'zod'
import { createStation } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({ name: z.string().trim().min(1).max(60), sort: z.number().int().optional() })

export default defineStaffHandler(['admin'], async (event, ctx) => createStation(ctx, await body(event, schema)), { whileSuspended: true })
