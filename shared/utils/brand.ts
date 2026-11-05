/**
 * Re-tematizado por tenant (ver _branding/TOKENS.md §Re-tematizar).
 * Solo se escriben variables --tenant-*; tokens.css deriva el resto. Estados, cocina y neutros
 * no se re-tematizan: un cliente con marca verde no puede volver verde el "a tiempo" de cocina.
 */

export interface BrandColors {
  primary?: string | null
  secondary?: string | null
  accent?: string | null
}

const INK = '#1C1F20'
const WHITE = '#FFFFFF'
/** Superficie oscura del personal: los colores de marca se aclaran hasta leerse sobre ella */
const DARK_SURFACE = '#17201A'
/** Superficie de la carta (arena-50): ahí el color principal se lee como texto */
const CARTA_SURFACE = '#FFFBF4'
const HEX = /^#[0-9a-fA-F]{6}$/

function channel(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Contraste WCAG entre dos colores #RRGGBB (1–21) */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** Texto sobre un color de marca: blanco o tinta, el que dé más contraste */
export function onColor(bg: string): string {
  return contrast(bg, WHITE) >= contrast(bg, INK) ? WHITE : INK
}

function mix(hex: string, target: string, t: number): string {
  const out = [1, 3, 5].map((i) => {
    const a = parseInt(hex.slice(i, i + 2), 16)
    const b = parseInt(target.slice(i, i + 2), 16)
    return Math.round(a + (b - a) * t).toString(16).padStart(2, '0')
  })
  return `#${out.join('')}`.toUpperCase()
}

/** Aclara el color hacia blanco hasta llegar a `min` de contraste sobre `bg` (para el modo oscuro) */
export function lightenUntil(hex: string, bg = DARK_SURFACE, min = 4.5): string {
  for (let t = 0; t <= 1; t += 0.05) {
    const c = mix(hex, WHITE, t)
    if (contrast(c, bg) >= min) return c
  }
  return WHITE
}

/** Oscurece hacia negro hasta llegar a `min` sobre `bg`. Sirve de sugerencia en el admin de marca */
export function darkenUntil(hex: string, bg = CARTA_SURFACE, min = 4.5): string {
  for (let t = 0; t <= 1; t += 0.05) {
    const c = mix(hex, '#000000', t)
    if (contrast(c, bg) >= min) return c
  }
  return '#000000'
}

/** Reglas del admin al guardar: principal legible como texto sobre la arena de la carta, secundario como acción sobre blanco */
export function brandIssues(colors: BrandColors): string[] {
  const issues: string[] = []
  if (colors.primary && HEX.test(colors.primary) && contrast(colors.primary, CARTA_SURFACE) < 4.5) issues.push('primary')
  if (colors.secondary && HEX.test(colors.secondary) && contrast(colors.secondary, WHITE) < 4.5) issues.push('secondary')
  return issues
}

/** Variables CSS de la marca del tenant, listas para el atributo style de <html> */
export function brandVars(colors?: BrandColors | null): Record<string, string> {
  const vars: Record<string, string> = {}
  if (colors?.primary && HEX.test(colors.primary)) {
    vars['--tenant-brand'] = colors.primary
    vars['--tenant-on-brand'] = onColor(colors.primary)
    const dark = lightenUntil(colors.primary)
    vars['--tenant-brand-dark'] = dark
    vars['--tenant-on-brand-dark'] = onColor(dark)
  }
  if (colors?.secondary && HEX.test(colors.secondary)) {
    vars['--tenant-brand-2'] = colors.secondary
    vars['--tenant-brand-2-dark'] = lightenUntil(colors.secondary)
  }
  // Solo decorativo (guirnalda de la carta): nunca lleva texto, así que no se valida contraste
  if (colors?.accent && HEX.test(colors.accent)) vars['--tenant-accent'] = colors.accent
  return vars
}

/** Igual que brandVars pero como texto "a:b;c:d" */
export function brandStyle(colors?: BrandColors | null): string {
  return Object.entries(brandVars(colors))
    .map(([k, v]) => `${k}:${v}`)
    .join(';')
}
