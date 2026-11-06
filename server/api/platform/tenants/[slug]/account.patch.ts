import { z } from 'zod'
import { usePlatformDb } from '../../../../db/client'
import { upsertAccount } from '../../../../domain/platform/accounts'
import { platformTenantId } from '../../../../domain/platform/scope'
import { body } from '../../../../utils/api'
import { billingStartDate, isoDate } from '../../../../utils/schemas'
import { definePlatformHandler, platformSlug } from '../../../../utils/platformApi'

const text = (max: number) => z.string().trim().max(max).nullable()
const schema = z.object({
  kind: z.enum(['pago', 'fundador', 'demo']).optional(),
  priceOverride: z.number().int().min(0).max(100_000_000).nullable().optional(),
  billingCycle: z.enum(['monthly', 'annual']).optional(),
  secondSite: z.boolean().optional(),
  installationFee: z.number().int().min(0).max(100_000_000).nullable().optional(),
  installationPaidAt: isoDate().nullable().optional(),
  cutDay: z.number().int().min(1).max(28).optional(),
  freeMonths: z.number().int().min(0).max(12).optional(),
  billingStartsOn: billingStartDate().nullable().optional(),
  contactName: text(120).optional(),
  contactPhone: text(40).optional(),
  notes: text(1000).optional()
})

export default definePlatformHandler(async (event, { user }) => {
  const patch = await body(event, schema)
  const tenantId = await platformTenantId(platformSlug(event))
  return upsertAccount(usePlatformDb(), tenantId, patch, user.id)
})
