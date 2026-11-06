import { revokeDevice } from '../../../../domain/devices'

/** Revoca el aparato: su sesión cae en la siguiente petición (401 device_revoked) y ya no ve el teclado */
export default defineStaffHandler(['admin'], (event, ctx, auth) => revokeDevice(ctx.tx, param(event, 'id'), auth.deviceId), { whileSuspended: true })
