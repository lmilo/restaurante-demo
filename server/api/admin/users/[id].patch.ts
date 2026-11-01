import { z } from 'zod'
import { updateUser } from '../../../domain/admin'
import * as s from '../../../utils/schemas'

const schema = z.object({ name: z.string().trim().min(1).max(60).optional(), role: s.role.optional(), pin: s.pin.optional(), active: z.boolean().optional() })

export default defineStaffHandler(['admin'], async (event, ctx) => updateUser(ctx, param(event, 'id'), await body(event, schema)))
