import { getOrderView } from '../../../domain/orders'

export default defineStaffHandler(['mesero', 'admin', 'cajero'], (event, ctx) => getOrderView(ctx, param(event, 'id')))
