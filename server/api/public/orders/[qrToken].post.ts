import { qrOrderInput, submitQrOrder } from '../../../domain/qrOrders'
import { DomainError } from '../../../domain/errors'
import { originStatus } from '../../../utils/sameOrigin'

/**
 * Pedido del cliente desde el QR de mesa. Público, así que además del token exige que la petición
 * venga de una página de este mismo host (Origin o Referer): sin eso cualquier script o curl con
 * una foto del QR podría mandar comandas. Límite por IP+mesa, idempotencia y topes en el dominio.
 */
export default defineEventHandler(async (event) => {
  try {
    if (originStatus(event) !== 'same') throw new DomainError(403, 'origin_required', 'Pide desde la carta que abre el QR de tu mesa.')
    const token = getRouterParam(event, 'qrToken') ?? ''
    if (!/^[\w-]{10,64}$/.test(token)) throw new DomainError(404, 'not_found', 'Mesa no encontrada')
    const order = await body(event, qrOrderInput)
    return await submitQrOrder({ token, ip: clientIp(event), order })
  } catch (err) {
    if (err instanceof DomainError && err.statusCode === 429) setHeader(event, 'Retry-After', Number(err.data?.retryAfterSeconds ?? 60))
    throw toHttpError(err)
  }
})
