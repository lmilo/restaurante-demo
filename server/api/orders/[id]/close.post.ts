import { closeOrderManually } from '../../../domain/orders'

/** Cierre a mano de la mesera cuando el tenant no usa caja (409 si la caja está encendida) */
export default defineStaffHandler(['mesero', 'admin'], (event, ctx) => closeOrderManually(ctx, param(event, 'id')), { whileSuspended: true })
