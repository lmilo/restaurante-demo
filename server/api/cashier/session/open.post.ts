import { z } from 'zod'
import { openSession } from '../../../domain/cashier'
import { money } from '../../../utils/schemas'

const schema = z.object({ openingFloat: money })

export default defineStaffHandler(['cajero', 'admin'], async (event, ctx) => {
  const { openingFloat } = await body(event, schema)
  return openSession(ctx, openingFloat)
}, { module: 'cashier' })
