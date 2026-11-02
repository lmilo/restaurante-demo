import { uncompItem } from '../../../../../domain/orders'

/** Quita la cortesía: la línea vuelve a su precio de carta */
export default defineStaffHandler(['mesero', 'admin', 'cajero'], (event, ctx) => uncompItem(ctx, param(event, 'id'), param(event, 'itemId')))
