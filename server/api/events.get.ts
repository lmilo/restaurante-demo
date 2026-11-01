import { z } from 'zod'
import { eventsAfter } from '../domain/events'
import { allowedChannel } from '../realtime/sse'

const schema = z.object({
  after: z.coerce.number().int().min(0).default(0),
  channels: z.string().min(1),
  limit: z.coerce.number().int().min(1).max(500).default(500)
})

export default defineStaffHandler(null, async (event, ctx, auth) => {
  const q = query(event, schema)
  const channels = q.channels.split(',').map((c) => c.trim()).filter((c) => c && allowedChannel(auth.role, c))
  return eventsAfter(ctx, q.after, channels, q.limit)
})
