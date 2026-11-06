import { regenerateQr } from '../../../../domain/admin'

export default defineStaffHandler(['admin'], (event, ctx) => regenerateQr(ctx, param(event, 'id')), { whileSuspended: true })
