import { saveLogo } from '../../../domain/brandLogo'
import { DomainError } from '../../../domain/errors'

/** Margen sobre los 2 MB del logo: el multipart agrega cabeceras y bordes */
const MAX_BODY_BYTES = 2.5 * 1024 * 1024

/** Sube el logo del bar (multipart, campo `file`). Se reprocesa a WebP de 512 px; ver server/domain/brandLogo.ts */
export default defineStaffHandler(['admin'], async (event, ctx) => {
  const declared = Number(getRequestHeader(event, 'content-length') ?? 0)
  if (declared > MAX_BODY_BYTES) throw new DomainError(413, 'file_too_large', 'El logo pesa más de 2 MB. Sube uno más liviano.')
  const parts = (await readMultipartFormData(event)) ?? []
  const files = parts.filter((p) => p.filename !== undefined)
  const file = files[0]
  if (files.length !== 1 || file?.name !== 'file') {
    throw new DomainError(400, 'invalid_upload', 'Sube un solo archivo en el campo «file».')
  }
  const settings = await saveLogo(ctx, file.data)
  return { logoUrl: settings.settings.brand.logoUrl }
}, { whileSuspended: true })
