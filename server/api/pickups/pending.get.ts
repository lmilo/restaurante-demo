import { pendingPickups } from '../../domain/kitchen'

/** Recordatorio de la mesera: enviados sin recoger por encima de kitchenThresholds.lateMin */
export default defineStaffHandler(['mesero', 'cajero', 'admin'], (_e, ctx) => pendingPickups(ctx))
