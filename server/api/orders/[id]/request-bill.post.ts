import { requestBill } from '../../../domain/orders'

export default defineStaffHandler(['mesero', 'admin', 'cajero'], (event, ctx) => requestBill(ctx, param(event, 'id')), { module: 'cashier', whileSuspended: true })
