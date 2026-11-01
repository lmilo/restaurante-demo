import { resolveQr } from '../../../domain/auth'
import { streamEvents } from '../../../realtime/sse'

/** Stream público del QR: solo el canal `menu` (agotados, porciones, cambios de carta) */
export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'qrToken') ?? ''
  const qr = /^[\w-]{10,64}$/.test(token) ? await resolveQr(token) : null
  if (!qr) throw createError({ statusCode: 404, statusMessage: 'not_found', message: 'Mesa no encontrada', data: { code: 'not_found' } })
  const lastEventId = getHeader(event, 'last-event-id')
  return streamEvents(event, qr.tenantId, ['menu'], lastEventId && /^\d+$/.test(lastEventId) ? Number(lastEventId) : undefined)
})
