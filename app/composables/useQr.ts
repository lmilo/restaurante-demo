import { encode, renderSVG } from 'uqr'

/**
 * Único generador de QR de la app (uqr, MIT). Corrección M: aguanta un 15 %
 * de daño, suficiente para una hoja impresa en la mesa o un tiquete térmico.
 */

/** SVG completo listo para v-html (documento POS de caja) */
export function qrSvg(text: string, border = 1): string {
  return renderSVG(text, { ecc: 'M', border, pixelSize: 1 })
}

/** Un solo `path` de módulos oscuros y su tamaño, para dibujarlo con colores propios (hoja de QR de admin) */
export function qrPath(text: string): { path: string; size: number } {
  const { data } = encode(text, { ecc: 'M', border: 0 })
  let d = ''
  data.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      if (!row[x]) {
        x++
        continue
      }
      const start = x
      while (x < row.length && row[x]) x++
      d += `M${start} ${y}h${x - start}v1h-${x - start}z`
    }
  })
  return { path: d, size: data.length }
}
