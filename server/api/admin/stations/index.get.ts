import { listStations } from '../../../domain/kitchen'

// El admin ve también las inactivas (sección «Inactivas»); cada fila trae `active`
export default defineStaffHandler(['admin'], (_e, ctx) => listStations(ctx, { includeInactive: true }))
