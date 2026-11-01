import { getOrderView } from '../../../domain/orders'

export default defineStaffHandler(null, (event, ctx) => getOrderView(ctx, param(event, 'id')))
