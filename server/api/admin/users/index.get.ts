import { listUsers } from '../../../domain/admin'

export default defineStaffHandler(['admin'], (_e, ctx) => listUsers(ctx))
