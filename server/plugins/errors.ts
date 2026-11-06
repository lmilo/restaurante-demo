import { randomUUID } from 'node:crypto'
import { logger, safeRoute } from '../utils/logger'

/**
 * Registra los 5xx (los 4xx son del cliente y ya viajan como respuesta). Solo ruta, método, código y requestId:
 * ni cuerpo, ni cabeceras, ni query string (puede traer tokens) ni el mensaje completo del error.
 */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('error', (error, ctx) => {
    const status = (error as { statusCode?: number }).statusCode ?? 500
    if (status < 500) return
    const event = ctx?.event
    // Render pone x-request-id en cada petición; sin él, un id propio sirve para cruzar con el 500 del cliente
    const requestId = (event && getRequestHeader(event, 'x-request-id')) || randomUUID()
    logger.error('error 5xx', {
      scope: 'http',
      requestId,
      method: event?.method,
      route: event ? safeRoute(event.path) : undefined,
      status,
      err: error
    })
  })
})
