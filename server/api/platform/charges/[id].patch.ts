import { z } from 'zod'
import { usePlatformDb } from '../../../db/client'
import { PAYMENT_METHODS, recordPayment } from '../../../domain/platform/charges'
import { body, param } from '../../../utils/api'
import { definePlatformHandler } from '../../../utils/platformApi'

const schema = z.object({
  amountPaid: z.number().int().min(0).max(1_000_000_000),
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD'),
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(120).nullish(),
  notes: z.string().trim().max(500).nullish()
})

export default definePlatformHandler(async (event, { user }) => {
  const id = param(event, 'id')
  const row = await recordPayment(usePlatformDb(), id, await body(event, schema), user.id)
  return { id: row.id, amountPaid: row.amountPaid, paidAt: row.paidAt, method: row.method, reference: row.reference, notes: row.notes }
})
