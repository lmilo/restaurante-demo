import { unlockUser } from '../../../../domain/auth'

/** Limpia el freno de PIN de esa persona en todos los aparatos (no toca el freno por IP) */
export default defineStaffHandler(['admin'], async (event, ctx) => ({ ok: true, cleared: await unlockUser(ctx.tx, param(event, 'id')) }), { whileSuspended: true })
