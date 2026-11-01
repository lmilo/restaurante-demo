import { listQuickNotes } from '../../../domain/admin'

export default defineStaffHandler(['admin'], (_e, ctx) => listQuickNotes(ctx))
