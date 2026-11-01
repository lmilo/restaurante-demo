import { listStations } from '../../../domain/kitchen'

export default defineStaffHandler(['admin'], (_e, ctx) => listStations(ctx))
