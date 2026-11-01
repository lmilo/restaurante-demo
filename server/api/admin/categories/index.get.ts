import { listCategories } from '../../../domain/admin'

export default defineStaffHandler(['admin'], (_e, ctx) => listCategories(ctx))
