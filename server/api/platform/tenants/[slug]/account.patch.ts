import { z } from 'zod'
import { usePlatformDb } from '../../../../db/client'
import { upsertAccount } from '../../../../domain/platform/accounts'
import { platformTenantId } from '../../../../domain/platform/scope'
import { body } from '../../../../utils/api'
import { definePlatformHandler, platformSlug } from '../../../../utils/platformApi'

const text = (max: number) => z.string().trim().max(max).nullable()
const schema = z.object({
  kind: z.enum(['pago', 'fundador', 'demo']).optional(),
  priceOverride: z.number().int().min(0).max(100_000_000).nullable().optional(),
  billingCycle: z.enum(['monthly', 'annual']).optional(),
  secondSite: z.boolean().optional(),
  installationFee: z.number().int().min(0).max(100_000_000).nullable().optional(),
  installationPaidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD').nullable().optional(),
  cutDay: z.number().int().min(1).max(28).optional(),
  freeMonths: z.number().int().min(0).max(12).optional(),
  billingStartsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD').refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v), 'Esa fecha no existe').nullable().optional(),
  contactName: text(120).optional(),
  contactPhone: text(40).optional(),
  notes: text(1000).optional()
})

export default definePlatformHandler(async (event, { user }) => {
  const patch = await body(event, schema)
  const tenantId = await platformTenantId(platformSlug(event))
  return upsertAccount(usePlatformDb(), tenantId, patch, user.id)
})
