import { listTables } from '../../domain/tables'

export default defineStaffHandler(['mesero', 'admin', 'cajero'], (_e, ctx) => listTables(ctx))
