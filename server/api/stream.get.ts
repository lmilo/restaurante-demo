import { z } from 'zod'
import { allowedChannel, streamEvents } from '../realtime/sse'

const schema = z.object({
  channels: z.string().min(1),
  after: z.coerce.number().int().min(0).optional()
})

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event)
  const q = query(event, schema)
  const channels = [...new Set(q.channels.split(',').map((c) => c.trim()).filter(Boolean))]
  const denied = channels.filter((c) => !allowedChannel(auth.role, c))
  if (denied.length) {
    throw createError({ statusCode: 403, statusMessage: 'forbidden', message: 'Canal no permitido', data: { code: 'channel_forbidden', channels: denied } })
  }
  const lastEventId = getHeader(event, 'last-event-id')
  const after = lastEventId && /^\d+$/.test(lastEventId) ? Number(lastEventId) : q.after
  return streamEvents(event, auth.tenantId, channels, after)
})
