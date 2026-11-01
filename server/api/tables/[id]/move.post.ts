import { z } from 'zod'
import { moveTable } from '../../../domain/tables'

const schema = z.object({ toTableId: z.uuid() })

export default defineStaffHandler(['mesero', 'admin', 'cajero'], async (event, ctx) => {
  const { toTableId } = await body(event, schema)
  return moveTable(ctx, param(event, 'id'), toTableId)
})
