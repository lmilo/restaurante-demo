import { getBill } from '../../../domain/cashier'

export default defineStaffHandler(null, (event, ctx) => getBill(ctx, param(event, 'id')))
