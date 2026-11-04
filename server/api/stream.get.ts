import { z } from 'zod'
import { withTenant } from '../db/tenant'
import { loadSettings } from '../domain/menu'
import { allowedChannel, moduleDeniedChannels, resumeFrom, STREAM_LIMITS, streamEvents } from '../realtime/sse'

const schema = z.object({
  channels: z.string().min(1).max(500),
  after: z.coerce.number().int().min(0).optional()
})

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event)
  const q = query(event, schema)
  const channels = [...new Set(q.channels.split(',').map((c) => c.trim()).filter(Boolean))]
  if (!channels.length) {
    throw createError({ statusCode: 400, statusMessage: 'validation_error', message: 'Indica al menos un canal', data: { code: 'validation_error' } })
  }
  const denied = channels.filter((c) => !allowedChannel(auth.role, c))
  if (denied.length) {
    throw createError({ statusCode: 403, statusMessage: 'forbidden', message: 'Canal no permitido', data: { code: 'channel_forbidden', channels: denied } })
  }
  const off = moduleDeniedChannels(channels, (await withTenant(auth.tenantId, (ctx) => loadSettings(ctx))).modules)
  if (off.length) {
    throw createError({ statusCode: 404, statusMessage: 'not_found', message: 'Este módulo no está activo en el restaurante', data: { code: 'module_disabled', channels: off } })
  }
  try {
    return await streamEvents(event, auth.tenantId, channels, resumeFrom(event, q.after), {
      audience: 'staff',
      limits: [{ key: `staff:${auth.userId}`, max: STREAM_LIMITS.staffPerUser }]
    })
  } catch (err) {
    throw toHttpError(err)
  }
})
