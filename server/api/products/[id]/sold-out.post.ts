import { markSoldOut } from '../../../../domain/menu'

export default defineStaffHandler(['cocina', 'admin'], (event, ctx) => markSoldOut(ctx, param(event, 'id')))
