import { z } from 'zod'
import { eventsAfter } from '../domain/events'
import { loadSettings } from '../domain/menu'
import { allowedChannel, moduleDeniedChannels } from '../realtime/sse'

const schema = z.object({
  after: z.coerce.number().int().min(0).default(0),
  channels: z.string().min(1),
  limit: z.coerce.number().int().min(1).max(500).default(500)
})

export default defineStaffHandler(null, async (event, ctx, auth) => {
  const q = query(event, schema)
  const wanted = [...new Set(q.channels.split(',').map((c) => c.trim()).filter(Boolean))]
  if (!wanted.length) {
    throw createError({ statusCode: 400, statusMessage: 'validation_error', message: 'Indica al menos un canal', data: { code: 'validation_error' } })
  }
  // Igual que el stream: pedir un canal ajeno es 403, no un resultado vacío en silencio
  const denied = wanted.filter((c) => !allowedChannel(auth.role, c))
  if (denied.length) {
    throw createError({ statusCode: 403, statusMessage: 'forbidden', message: 'Canal no permitido', data: { code: 'channel_forbidden', channels: denied } })
  }
  const off = moduleDeniedChannels(wanted, (await loadSettings(ctx)).modules)
  if (off.length) {
    throw createError({ statusCode: 404, statusMessage: 'not_found', message: 'Este módulo no está activo en el restaurante', data: { code: 'module_disabled', channels: off } })
  }
  const channels = wanted
  return eventsAfter(ctx, q.after, channels, q.limit)
})
