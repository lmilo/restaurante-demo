import { listModifierGroups } from '../../../domain/admin'

export default defineStaffHandler(['admin'], (_e, ctx) => listModifierGroups(ctx))
