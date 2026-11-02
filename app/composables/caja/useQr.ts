import { renderSVG } from './vendor/uqr.mjs'

/** SVG del QR para un texto (qrUrl del documento POS). Sin librerías: ver vendor/uqr.mjs */
export function qrSvg(text: string, border = 1): string {
  return renderSVG(text, { ecc: 'M', border, pixelSize: 1 })
}
