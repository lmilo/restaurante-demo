import { getFiscalDocument } from '../../../fiscal'

/** Datos completos para imprimir el documento POS (simulado) */
export default defineStaffHandler(['cajero', 'admin'], (event, ctx) => getFiscalDocument(ctx, param(event, 'id')), { module: 'cashier' })
