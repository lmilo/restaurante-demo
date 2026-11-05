import { z } from 'zod'
import { closeSession } from '../../../domain/cashier'
import { money } from '../../../utils/schemas'

const schema = z.object({ countedCash: money, notes: z.string().trim().max(500).nullish() })

export default defineStaffHandler(['cajero', 'admin'], async (event, ctx) => closeSession(ctx, await body(event, schema)), { module: 'cashier', whileSuspended: true })
