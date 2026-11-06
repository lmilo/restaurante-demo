/** Dinero en enteros COP (con INC incluido). Formato de BRAND.md: "$ 18.000", sin decimales */

const cop = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0, minimumFractionDigits: 0 })
const plain = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })

/** 18000 → "$ 18.000" (espacio normal entre el signo y la cifra, negativos como "-$ 12.000") */
export function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const abs = Math.abs(Math.round(value))
  const text = `$ ${plain.format(abs)}`
  return value < 0 ? `-${text}` : text
}

/** Para KPI: 2.400.000 → "$ 2,4 M", 186.000 → "$ 186 mil", 9.500 → "$ 9.500" */
export function formatMoneyCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  if (abs >= 1_000_000) return `${sign}$ ${(abs / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
  if (abs >= 100_000) return `${sign}$ ${Math.round(abs / 1000).toLocaleString('es-CO')} mil`
  return formatMoney(value)
}

/** Solo la cifra con separador de miles: 18000 → "18.000" (tablas donde el $ va en la cabecera) */
export function formatNumber(value: number): string {
  return plain.format(value)
}

/** Formato oficial de Intl por si se necesita el símbolo exacto de COP */
export function formatMoneyIntl(value: number): string {
  return cop.format(value)
}

const PESOS_PLAIN = /^\d{1,12}$/
// Miles con «.» o espacio (también el espacio duro que mete el portapapeles): «150.000», «1 500 000»
const PESOS_THOUSANDS = /^\d{1,3}(?:[.\s ]\d{3})+$/

/**
 * Lo que una persona escribe en un campo de pesos → entero COP. Estricto a propósito:
 * «150.000», «150 000», «150000» y «$150.000» valen; negativos, decimales, comas,
 * letras y vacío devuelven `null` (nunca un número inventado a partir de los dígitos sueltos).
 */
export function parsePesos(text: string | null | undefined): number | null {
  const t = (text ?? '').trim().replace(/^\$\s*/, '')
  if (!PESOS_PLAIN.test(t) && !PESOS_THOUSANDS.test(t)) return null
  const n = Number(t.replace(/[.\s ]/g, ''))
  return Number.isSafeInteger(n) ? n : null
}

/** Mensaje de campo para el formulario: vacío es error solo si el campo es obligatorio */
export function pesosError(text: string | null | undefined, opts: { required?: boolean } = {}): string | null {
  if (!(text ?? '').trim()) return opts.required ? 'Escribe una cifra, p. ej. 150.000' : null
  return parsePesos(text) === null ? 'Escribe solo números enteros, p. ej. 150.000 (sin comas, decimales ni signo)' : null
}
