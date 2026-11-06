import { z } from 'zod'
import { createOrder } from '../../domain/orders'

const schema = z.object({
  id: z.uuid().optional(),
  channel: z.enum(['mesa', 'llevar', 'barra']),
  tableId: z.uuid().nullish(),
  guests: z.number().int().min(1).max(30).nullish(),
  note: z.string().trim().max(200).nullish(),
  /** Cuenta en barra: nombre del cliente (obligatorio en barra) */
  // NFC: «José» compuesto y «José» con tilde combinada son el mismo nombre para quien lo lee
  tabName: z.string().trim().min(1).max(40).transform((s) => s.normalize('NFC')).nullish()
})

export default defineStaffHandler(['mesero', 'admin', 'cajero'], async (event, ctx) => createOrder(ctx, await body(event, schema)))
