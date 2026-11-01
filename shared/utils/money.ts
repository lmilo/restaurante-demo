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
