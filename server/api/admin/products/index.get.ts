import { listProducts } from '../../../domain/admin'

export default defineStaffHandler(['admin'], (_e, ctx) => listProducts(ctx))
