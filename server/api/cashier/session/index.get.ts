import { currentSession } from '../../../domain/cashier'

export default defineStaffHandler(['cajero', 'admin'], async (_e, ctx) => ({ session: await currentSession(ctx) }), { module: 'cashier' })
