import { listStations } from '../../domain/kitchen'

export default defineStaffHandler(null, (_e, ctx) => listStations(ctx))
