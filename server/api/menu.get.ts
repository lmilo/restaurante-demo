import { getMenu } from '../domain/menu'

export default defineStaffHandler(null, (_e, ctx) => getMenu(ctx, { publicView: false }))
