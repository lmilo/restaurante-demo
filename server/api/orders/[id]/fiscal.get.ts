import { getFiscalForOrder } from '../../../fiscal'

export default defineStaffHandler(['admin', 'cajero'], (event, ctx) => getFiscalForOrder(ctx, param(event, 'id')), { module: 'cashier' })
