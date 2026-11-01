import { getSettings } from '../../domain/admin'

export default defineStaffHandler(['admin'], (_e, ctx) => getSettings(ctx))
