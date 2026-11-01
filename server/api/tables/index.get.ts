import { listTables } from '../../domain/tables'

export default defineStaffHandler(null, (_e, ctx) => listTables(ctx))
