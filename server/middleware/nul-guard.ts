import { jsonTextHasNul, NUL_MESSAGE, urlHasNul } from '../utils/nul'

const WITH_BODY = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * Un solo filtro para toda la API: ruta, query y cuerpo JSON sin \u0000. Cubre también las rutas
 * que leen query o params sin zod (slug de tenant, tokens). El cuerpo se lee una vez; h3 lo
 * deja en caché y `readBody` del handler no lo vuelve a consumir.
 */
export default defineEventHandler(async (event) => {
  let bad = urlHasNul(event.path)
  if (!bad && WITH_BODY.has(event.method) && String(getHeader(event, 'content-type') ?? '').includes('json')) {
    const raw = await readRawBody(event, 'utf8').catch(() => undefined)
    bad = typeof raw === 'string' && jsonTextHasNul(raw)
  }
  if (!bad) return
  throw createError({ statusCode: 400, statusMessage: 'validation_error', message: NUL_MESSAGE, data: { code: 'validation_error' } })
})
