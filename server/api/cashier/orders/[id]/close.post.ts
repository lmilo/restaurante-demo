import { closeZeroBalance } from '../../../../domain/cashier'

/** Cierra sin cobro una cuenta con saldo 0 (todo en cortesía o ya cubierto por abonos) y emite el POS */
export default defineStaffHandler(['cajero', 'admin'], (event, ctx) => closeZeroBalance(ctx, param(event, 'id')), { module: 'cashier', whileSuspended: true })
