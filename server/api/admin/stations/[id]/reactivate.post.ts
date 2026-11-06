import { reactivateStation } from '../../../../domain/admin'

export default defineStaffHandler(['admin'], (event, ctx) => reactivateStation(ctx, param(event, 'id')), { whileSuspended: true })
