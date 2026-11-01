import { markSoldOut } from '../../../domain/menu'

export default defineStaffHandler(['mesero', 'cajero', 'admin'], (event, ctx) => markSoldOut(ctx, param(event, 'id')))
