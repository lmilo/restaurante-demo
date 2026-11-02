import { z } from 'zod'
import { compItem } from '../../../../../domain/orders'
import { compReason } from '../../../../../utils/schemas'

const schema = z.object({
  reason: compReason,
  /** Obligatorio con reason «otro» */
  note: z.string().trim().max(120).nullish()
})

/** Marca la línea como cortesía (docs/API.md §5): se prepara igual, se cobra $0 */
export default defineStaffHandler(['mesero', 'admin', 'cajero'], async (event, ctx) =>
  compItem(ctx, param(event, 'id'), param(event, 'itemId'), await body(event, schema))
)
