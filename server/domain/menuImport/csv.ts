import { badRequest, DomainError } from '../errors'

/**
 * Lector del CSV de la carta (Excel › Guardar como CSV). Puro: sin base ni red, para probarlo solo.
 *
 * Encabezados aceptados (sin mayúsculas, tildes ni espacios sobrantes):
 *   categoria*  categoria, categorias, category, seccion, grupo, rubro
 *   nombre*     nombre, producto, plato, item, articulo, name, nombre del producto
 *   precio*     precio, valor, price, pvp, precio venta, precio de venta
 *   impuesto    impuesto, impuestos, iva, inc, tax
 *   estacion    estacion, station, area
 *   descripcion descripcion, description, detalle
 *   sku         sku, codigo, code, referencia, ref
 */

export const MAX_BYTES = 256 * 1024
export const MAX_ROWS = 500
/** Mismos topes que POST /api/admin/products y /categories */
const MAX_NAME = 80
const MAX_CATEGORY = 60
const MAX_DESCRIPTION = 300
const MAX_SKU = 30
const MAX_PRICE = 100_000_000

export type TaxCode = 'INC8' | 'IVA19' | 'EXCL'

export interface ImportRow {
  /** Línea del archivo donde empieza el registro (el encabezado es la 1) */
  line: number
  category: string
  name: string
  /** Pesos enteros (products.price es integer en pesos, no centavos); null si no se pudo leer */
  price: number | null
  /** null = la fila no lo trae: al crear vale INC8, al actualizar se deja el que tiene */
  taxCode: TaxCode | null
  station: string | null
  description: string | null
  sku: string | null
  /** Errores de lectura de la propia fila; el dominio le suma los que dependen de la base */
  errors: string[]
}

type Field = 'category' | 'name' | 'price' | 'tax' | 'station' | 'description' | 'sku'

const SYNONYMS: Record<Field, string[]> = {
  category: ['categoria', 'categorias', 'category', 'seccion', 'grupo', 'rubro'],
  name: ['nombre', 'producto', 'plato', 'item', 'articulo', 'name', 'nombre del producto'],
  price: ['precio', 'valor', 'price', 'pvp', 'precio venta', 'precio de venta'],
  tax: ['impuesto', 'impuestos', 'iva', 'inc', 'tax'],
  station: ['estacion', 'station', 'area'],
  description: ['descripcion', 'description', 'detalle'],
  sku: ['sku', 'codigo', 'code', 'referencia', 'ref']
}
const FIELD_OF = new Map<string, Field>(Object.entries(SYNONYMS).flatMap(([f, list]) => list.map((h) => [h, f as Field] as const)))
const REQUIRED: Field[] = ['category', 'name', 'price']
const FIELD_LABEL: Record<Field, string> = {
  category: 'categoria',
  name: 'nombre',
  price: 'precio',
  tax: 'impuesto',
  station: 'estacion',
  description: 'descripcion',
  sku: 'sku'
}

/** minúsculas, sin tildes y con un solo espacio entre palabras */
export function normalizeHeader(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

// ---------------------------------------------------------------- texto

/** UTF-8; si no lo es (Excel en Windows guarda en windows-1252) se reintenta como windows-1252. Quita el BOM. */
export function decodeCsv(bytes: Uint8Array): string {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    // No es UTF-8 válido: Excel en Windows guarda en windows-1252
    text = new TextDecoder('windows-1252').decode(bytes)
  }
  return text.replace(/^﻿/, '')
}

function detectDelimiter(text: string): string {
  // Primera línea con contenido, contando solo separadores fuera de comillas
  const counts: Record<string, number> = { ';': 0, ',': 0, '\t': 0 }
  let inQuotes = false
  let started = false
  for (const ch of text) {
    if (ch === '"') {
      inQuotes = !inQuotes
      started = true
    } else if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (started) break
    } else {
      if (!inQuotes && ch in counts) counts[ch]!++
      if (!/\s/.test(ch)) started = true
    }
  }
  // En empate gana ';' (Excel en español), luego ',' y tab
  const best = [';', ',', '\t'].sort((x, y) => counts[y]! - counts[x]!)[0]!
  return counts[best]! > 0 ? best : ','
}

/** RFC 4180: comillas dobles, "" escapado, saltos de línea dentro de comillas, CRLF/LF/CR. */
export function parseRecords(text: string, delimiter = detectDelimiter(text)): { line: number; cells: string[] }[] {
  const out: { line: number; cells: string[] }[] = []
  let cells: string[] = []
  let cell = ''
  let inQuotes = false
  let atFieldStart = true
  let line = 1
  let startLine = 1
  let quoteLine = 1

  const endCell = () => {
    cells.push(cell)
    cell = ''
    atFieldStart = true
  }
  const endRecord = () => {
    endCell()
    out.push({ line: startLine, cells })
    cells = []
  }

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i++
        } else inQuotes = false
      } else {
        if (ch === '\n') line++
        cell += ch
      }
      continue
    }
    if (ch === '"' && atFieldStart) {
      inQuotes = true
      quoteLine = line
      atFieldStart = false
    } else if (ch === delimiter) endCell()
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      endRecord()
      line++
      startLine = line
    } else {
      cell += ch
      atFieldStart = false
    }
  }
  if (inQuotes) throw badRequest('csv_invalid', `Una comilla de la línea ${quoteLine} no se cierra. Revisa ese texto en el archivo.`)
  if (cell !== '' || cells.length) endRecord()
  return out
}

// ---------------------------------------------------------------- valores

export type PriceResult = { ok: true; value: number } | { ok: false; error: string }

/**
 * Precio en pesos colombianos: `$12.000`, `12.000`, `12000`, `12.000,00`, `12 000`.
 * El punto agrupa miles y la coma separa decimales; solo se aceptan decimales en cero (no hay centavos).
 */
export function parsePesos(raw: string): PriceResult {
  const s = raw.replace(/[\s ]+/g, '').replace(/^\$/, '').replace(/cop$/i, '')
  if (!s) return { ok: false, error: 'Falta el precio.' }
  if (s.startsWith('-') || s.startsWith('(')) return { ok: false, error: 'El precio no puede ser negativo.' }
  if (!/^[0-9.,]+$/.test(s)) return { ok: false, error: `El precio «${raw.trim()}» no es un número.` }

  const bad = { ok: false as const, error: `El precio «${raw.trim()}» no tiene un formato válido. Escríbelo como 12000 o 12.000.` }
  const lastDot = s.lastIndexOf('.')
  const lastComma = s.lastIndexOf(',')
  const decimalAt = Math.max(lastDot, lastComma)
  let integer = s
  let decimals = ''
  if (decimalAt >= 0) {
    const sep = s[decimalAt]!
    const after = s.length - decimalAt - 1
    const other = sep === '.' ? ',' : '.'
    const onlyOne = s.split(sep).length === 2
    // Si ya hay del otro tipo, o es único con ≠3 dígitos detrás, el último separador es decimal. Un solo
    // separador con 3 dígitos detrás es de miles ("12.000"): así se escribe en Colombia.
    const isDecimal = s.includes(other) ? true : onlyOne && after !== 3
    if (isDecimal) {
      if (!onlyOne || after === 0) return bad
      integer = s.slice(0, decimalAt)
      decimals = s.slice(decimalAt + 1)
    }
  }
  if (decimals && /[^0]/.test(decimals)) return { ok: false, error: 'Usa pesos enteros, sin centavos (por ejemplo 12.000).' }
  // Lo que queda son miles: grupos de 3 dígitos tras un primer grupo de 1 a 3, todos con el mismo separador
  const groups = integer.split(/[.,]/)
  const seps = new Set(integer.match(/[.,]/g) ?? [])
  if (seps.size > 1 || groups[0] === '' || (groups.length > 1 && (groups[0]!.length > 3 || groups.slice(1).some((g) => g.length !== 3)))) return bad
  const value = Number(groups.join(''))
  if (value < 1) return { ok: false, error: 'El precio debe ser mayor que 0.' }
  if (value > MAX_PRICE) return { ok: false, error: 'El precio es demasiado alto (máximo $ 100.000.000).' }
  return { ok: true, value }
}

export function parseTax(raw: string): TaxCode | null | 'invalid' {
  const k = normalizeHeader(raw).replace(/ /g, '')
  if (!k) return null
  if (['inc8', 'inc', '8'].includes(k)) return 'INC8'
  if (['iva19', 'iva', '19'].includes(k)) return 'IVA19'
  if (['excl', 'excluido', 'excluida', 'excluidos', 'sinimpuesto'].includes(k)) return 'EXCL'
  return 'invalid'
}

// ---------------------------------------------------------------- archivo

/** Lee el CSV completo. Errores de archivo (tamaño, columnas) lanzan 4xx; los de fila quedan en `row.errors`. */
export function parseMenuCsv(input: string | Uint8Array): ImportRow[] {
  const size = typeof input === 'string' ? new TextEncoder().encode(input).length : input.length
  if (size > MAX_BYTES) throw new DomainError(413, 'csv_too_large', `El archivo pesa más de ${MAX_BYTES / 1024} KB. Divide la carta en dos archivos.`)
  const text = (typeof input === 'string' ? input : decodeCsv(input)).replace(/^﻿/, '')

  const records = parseRecords(text).filter((r) => r.cells.some((c) => c.trim() !== ''))
  const header = records.shift()
  if (!header) throw badRequest('csv_empty', 'El archivo está vacío.')

  const col = new Map<Field, number>()
  header.cells.forEach((h, i) => {
    const f = FIELD_OF.get(normalizeHeader(h))
    if (f && !col.has(f)) col.set(f, i)
  })
  const missing = REQUIRED.filter((f) => !col.has(f))
  if (missing.length) {
    throw badRequest('csv_missing_columns', `Faltan columnas en el encabezado: ${missing.map((f) => FIELD_LABEL[f]).join(', ')}.`, { missing: missing.map((f) => FIELD_LABEL[f]) })
  }
  if (!records.length) throw badRequest('csv_empty', 'El archivo solo trae el encabezado: agrega al menos un producto.')
  if (records.length > MAX_ROWS) {
    throw badRequest('csv_too_many_rows', `El archivo tiene ${records.length} filas y el máximo es ${MAX_ROWS}. Divide la carta en varios archivos.`, { rows: records.length, max: MAX_ROWS })
  }

  return records.map((rec) => {
    const get = (f: Field) => (col.has(f) ? (rec.cells[col.get(f)!] ?? '').trim() : '')
    const errors: string[] = []
    const category = get('category')
    const name = get('name')
    if (!category) errors.push('Falta la categoría.')
    else if (category.length > MAX_CATEGORY) errors.push(`La categoría pasa de ${MAX_CATEGORY} caracteres.`)
    if (!name) errors.push('Falta el nombre.')
    else if (name.length > MAX_NAME) errors.push(`El nombre pasa de ${MAX_NAME} caracteres.`)

    const p = parsePesos(get('price'))
    if (!p.ok) errors.push(p.error)

    const tax = parseTax(get('tax'))
    if (tax === 'invalid') errors.push(`Impuesto «${get('tax')}» no reconocido. Usa INC8, IVA19 o EXCL.`)

    const description = get('description') || null
    if (description && description.length > MAX_DESCRIPTION) errors.push(`La descripción pasa de ${MAX_DESCRIPTION} caracteres.`)
    const sku = get('sku') || null
    if (sku && sku.length > MAX_SKU) errors.push(`El SKU pasa de ${MAX_SKU} caracteres.`)

    return {
      line: rec.line,
      category,
      name,
      price: p.ok ? p.value : null,
      taxCode: tax === 'invalid' ? null : tax,
      station: get('station') || null,
      description,
      sku,
      errors
    }
  })
}
