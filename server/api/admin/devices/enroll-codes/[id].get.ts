import { enrollCodeStatus } from '../../../../domain/devices'

/** Estado del código para cerrar el QR cuando el aparato se autoriza (polling cada 2 s) */
export default defineStaffHandler(['admin'], (event, ctx) => enrollCodeStatus(ctx.tx, param(event, 'id')))
