import { listOpenOrders } from '../../../domain/cashier'

export default defineStaffHandler(['cajero', 'admin'], (_e, ctx) => listOpenOrders(ctx), { module: 'cashier' })
