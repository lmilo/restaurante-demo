import { removeLogo } from '../../../domain/brandLogo'

/** Quita el logo subido: el bar vuelve a mostrar el monograma con su nombre */
export default defineStaffHandler(['admin'], async (_event, ctx) => {
  const settings = await removeLogo(ctx)
  return { logoUrl: settings.settings.brand.logoUrl }
}, { whileSuspended: true })
