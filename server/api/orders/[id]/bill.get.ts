import { getBill } from '../../../domain/cashier'

export default defineStaffHandler(['mesero', 'admin', 'cajero'], (event, ctx) => getBill(ctx, param(event, 'id')), { module: 'cashier' })
