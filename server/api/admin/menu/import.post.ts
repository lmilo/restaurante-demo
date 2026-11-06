import { z } from 'zod'
import { applyImport, planImport } from '../../../domain/menuImport'
import { MAX_BYTES, parseMenuCsv } from '../../../domain/menuImport/csv'
import { DomainError } from '../../../domain/errors'

/** Margen sobre los 256 KB del CSV: el multipart agrega cabeceras y bordes */
const MAX_BODY_BYTES = MAX_BYTES + 4096

const flag = z.enum(['1', 'true', '0', 'false']).optional().transform((v) => v === '1' || v === 'true')
const params = z.object({ dryRun: flag, updateExisting: flag })

/**
 * Importa la carta desde un CSV: multipart con el campo `file`, o JSON `{ csv }`.
 * `?dryRun=1` solo devuelve el plan (no escribe); `?updateExisting=1` actualiza los productos que ya existen.
 */
export default defineStaffHandler(['admin'], async (event, ctx) => {
  const { dryRun, updateExisting } = query(event, params)
  const declared = Number(getRequestHeader(event, 'content-length') ?? 0)
  if (declared > MAX_BODY_BYTES) throw new DomainError(413, 'csv_too_large', `El archivo pesa más de ${MAX_BYTES / 1024} KB. Divide la carta en dos archivos.`)

  let input: string | Uint8Array
  if (getRequestHeader(event, 'content-type')?.startsWith('multipart/form-data')) {
    const parts = (await readMultipartFormData(event)) ?? []
    const files = parts.filter((p) => p.filename !== undefined)
    if (files.length !== 1 || files[0]!.name !== 'file') throw new DomainError(400, 'invalid_upload', 'Sube un solo archivo en el campo «file».')
    input = new Uint8Array(files[0]!.data)
  } else {
    input = (await body(event, z.object({ csv: z.string().min(1) }))).csv
  }

  const rows = parseMenuCsv(input)
  return dryRun ? planImport(ctx, rows, { updateExisting }) : applyImport(ctx, rows, { updateExisting })
}, { whileSuspended: true })
