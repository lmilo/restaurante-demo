import { unmergeTables } from '../../../domain/tables'

export default defineStaffHandler(['mesero', 'admin', 'cajero'], (event, ctx) => unmergeTables(ctx, param(event, 'id')))
