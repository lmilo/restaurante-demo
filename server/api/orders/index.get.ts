import { listOpenOrders } from '../../domain/cashier'

/** Órdenes abiertas (mesa y para llevar) con totales y estado derivado */
export default defineStaffHandler(null, (_e, ctx) => listOpenOrders(ctx))
