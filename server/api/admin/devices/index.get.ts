import { listDevices } from '../../../domain/devices'

/** Dispositivos autorizados del restaurante; `current` marca el aparato desde el que se consulta */
export default defineStaffHandler(['admin'], (_event, ctx, auth) => listDevices(ctx.tx, auth.deviceId))
