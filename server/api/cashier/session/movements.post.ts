import { z } from 'zod'
import { addMovement } from '../../../domain/cashier'
import { positiveMoney, reason } from '../../../utils/schemas'

const schema = z.object({ type: z.enum(['in', 'out']), amount: positiveMoney, reason })

export default defineStaffHandler(['cajero', 'admin'], async (event, ctx) => addMovement(ctx, await body(event, schema)), { module: 'cashier', whileSuspended: true })
