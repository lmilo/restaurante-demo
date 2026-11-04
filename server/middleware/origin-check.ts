import { originStatus } from '../utils/sameOrigin'

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * Defensa CSRF para las rutas que cambian estado: si el navegador manda Origin (o,
 * sin Origin, Referer) debe ser el mismo host al que se hace la petición. Detrás de
 * un túnel el Host es el dominio del túnel, así que sigue coincidiendo. Sin ninguno
 * de los dos (curl, tests, servidores) se permite: ahí no hay cookie ajena que abusar.
 * Las rutas públicas que crean pedidos (QR) exigen además que venga (ver `originStatus`).
 */
export default defineEventHandler((event) => {
  if (!MUTATING.has(event.method)) return
  if (originStatus(event) !== 'mismatch') return
  throw createError({
    statusCode: 403,
    statusMessage: 'forbidden',
    message: 'Origen no permitido',
    data: { code: 'origin_mismatch' }
  })
})
