import { dashboardToday } from '../../domain/dashboard'

export default defineStaffHandler(['admin'], (_e, ctx) => dashboardToday(ctx))
