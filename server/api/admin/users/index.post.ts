import { z } from 'zod'
import { createUser } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({ name: z.string().trim().min(1).max(60), role: s.role, pin: s.pin })

export default defineStaffHandler(['admin'], async (event, ctx) => createUser(ctx, await body(event, schema)), { whileSuspended: true })
