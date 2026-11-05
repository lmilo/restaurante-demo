import { z } from 'zod'
import { DomainError } from '../../../../domain/errors'
import { inTenant, platformTenantId } from '../../../../domain/platform/scope'
import { setStatus, TENANT_STATUSES } from '../../../../domain/platform/status'
import { body } from '../../../../utils/api'
import { definePlatformHandler, platformSlug } from '../../../../utils/platformApi'

const schema = z.object({
  status: z.enum(TENANT_STATUSES as [string, ...string[]]),
  reason: z.string().trim().min(3).max(300),
  confirmSlug: z.string().optional()
})

export default definePlatformHandler(async (event, { user }) => {
  const input = await body(event, schema)
  const slug = platformSlug(event)
  // Suspender corta el servicio a un bar: se pide escribir su slug para que no sea un clic por error
  if (input.status === 'suspended' && input.confirmSlug !== slug) {
    throw new DomainError(400, 'confirm_mismatch', 'Escribe el identificador del restaurante para confirmar la suspensión')
  }
  const tenantId = await platformTenantId(slug)
  return inTenant(tenantId, (ctx) => setStatus(ctx, { status: input.status as 'active' | 'past_due' | 'suspended', reason: input.reason, actorId: user.id }))
})
