import { deleteStation } from '../../../domain/admin'

export default defineStaffHandler(['admin'], (event, ctx) => deleteStation(ctx, param(event, 'id')), { whileSuspended: true })
