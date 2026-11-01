import { z } from 'zod'
import { fireCourse } from '../../../domain/orders'

const schema = z.object({ course: z.number().int().min(1).max(5) })

export default defineStaffHandler(['mesero', 'admin', 'cajero', 'cocina'], async (event, ctx) => {
  const { course } = await body(event, schema)
  return fireCourse(ctx, param(event, 'id'), course)
})
