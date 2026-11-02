import { z } from 'zod'
import { resolveQr } from '../../../domain/auth'
import { resumeFrom, STREAM_LIMITS, streamEvents } from '../../../realtime/sse'

/**
 * Stream público del QR: solo el canal `menu` (agotados, porciones, cambios de carta),
 * con eventos proyectados sin actor, replay acotado y cupo de conexiones por IP y tenant.
 */
export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'qrToken') ?? ''
  const qr = /^[\w-]{10,64}$/.test(token) ? await resolveQr(token) : null
  if (!qr) throw createError({ statusCode: 404, statusMessage: 'not_found', message: 'Mesa no encontrada', data: { code: 'not_found' } })
  try {
    const { after } = query(event, z.object({ after: z.coerce.number().int().min(0).optional() }))
    return await streamEvents(event, qr.tenantId, ['menu'], resumeFrom(event, after), {
      audience: 'public',
      limits: [
        { key: `public-ip:${qr.tenantId}:${clientIp(event)}`, max: STREAM_LIMITS.publicPerIp },
        { key: `public-tenant:${qr.tenantId}`, max: STREAM_LIMITS.publicPerTenant }
      ]
    })
  } catch (err) {
    throw toHttpError(err)
  }
})
