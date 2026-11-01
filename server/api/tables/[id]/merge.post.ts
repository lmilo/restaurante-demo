import { z } from 'zod'
import { mergeTables } from '../../../domain/tables'

const schema = z.object({ tableIds: z.array(z.uuid()).min(1).max(9) })

export default defineStaffHandler(['mesero', 'admin', 'cajero'], async (event, ctx) => {
  const { tableIds } = await body(event, schema)
  return mergeTables(ctx, param(event, 'id'), tableIds)
})
