import { z } from 'zod'
import { resumeFrom, STREAM_LIMITS, streamEvents } from '../../../../realtime/sse'
import { resolvePublicMenuTenant } from '../../../../domain/publicMenu'

/** Stream de la carta pública por slug: mismo canal `menu`, proyección y cupos que el del QR de mesa */
export default defineEventHandler(async (event) => {
  try {
    const tenantId = await resolvePublicMenuTenant(getRouterParam(event, 'slug') ?? '')
    const { after } = query(event, z.object({ after: z.coerce.number().int().min(0).optional() }))
    return await streamEvents(event, tenantId, ['menu'], resumeFrom(event, after), {
      audience: 'public',
      limits: [
        { key: `public-ip:${tenantId}:${clientIp(event)}`, max: STREAM_LIMITS.publicPerIp },
        { key: `public-tenant:${tenantId}`, max: STREAM_LIMITS.publicPerTenant }
      ]
    })
  } catch (err) {
    throw toHttpError(err)
  }
})
