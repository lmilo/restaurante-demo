import { listAdminTables } from '../../../domain/admin'

export default defineStaffHandler(['admin'], (_e, ctx) => listAdminTables(ctx))
