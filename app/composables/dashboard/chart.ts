/** Utilidades puras para los gráficos SVG del dashboard (sin dependencias) */

/** Techo "redondo" para el eje: 1, 2, 2.5, 5 × 10^n */
export function niceMax(max: number): number {
  if (max <= 0) return 1
  const exp = 10 ** Math.floor(Math.log10(max))
  const f = max / exp
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10
  return nice * exp
}

/** Marcas del eje Y de 0 a `top` en `count` pasos */
export function ticks(top: number, count = 4): number[] {
  return Array.from({ length: count + 1 }, (_, i) => (top / count) * i)
}

/** Columna con extremo superior redondeado (4 px) y base recta, anclada a la línea base */
export function columnPath(x: number, baseY: number, w: number, h: number, r = 4): string {
  if (h <= 0) return ''
  const rr = Math.min(r, h, w / 2)
  const top = baseY - h
  return `M${x},${baseY}V${top + rr}Q${x},${top} ${x + rr},${top}H${x + w - rr}Q${x + w},${top} ${x + w},${top + rr}V${baseY}Z`
}
