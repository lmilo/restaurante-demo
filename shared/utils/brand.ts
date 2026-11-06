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

/**
 * Pares tipográficos curados (lista cerrada: el bar elige uno, no escribe fuentes libres).
 * `display` = titulares, títulos de la carta y precios grandes; `script` = nombre del bar sin logo y lema.
 * Las familias nuevas se cargan en nuxt.config.ts (@nuxt/fonts); `neutra` solo usa Figtree, que ya va en el bundle.
 */
export const FONT_PAIR_KEYS = ['neutra', 'comal', 'bistro', 'taller'] as const
export type FontPairKey = (typeof FONT_PAIR_KEYS)[number]

export interface FontPair {
  label: string
  description: string
  display: { family: string; weight: number }
  script: { family: string; weight: number; style: 'normal' | 'italic' }
}

export const FONT_PAIRS: Record<FontPairKey, FontPair> = {
  neutra: {
    label: 'Neutra',
    description: 'Sans redondeada y sólida. La de cualquier bar nuevo.',
    display: { family: "'Figtree', ui-sans-serif, system-ui, 'Segoe UI', Roboto, sans-serif", weight: 800 },
    script: { family: "'Figtree', ui-sans-serif, system-ui, 'Segoe UI', Roboto, sans-serif", weight: 800, style: 'normal' }
  },
  comal: {
    label: 'Comal Azul',
    description: 'Titulares condensados en mayúsculas y nombre a pincel.',
    display: { family: "'Bebas Neue', 'Oswald', 'Arial Narrow', sans-serif", weight: 400 },
    script: { family: "'Kaushan Script', 'Brush Script MT', cursive", weight: 400, style: 'normal' }
  },
  bistro: {
    label: 'Bistró',
    description: 'Serif con carácter, para cartas de cocina de autor.',
    display: { family: "'Fraunces', Georgia, 'Times New Roman', serif", weight: 800 },
    script: { family: "'Fraunces', Georgia, 'Times New Roman', serif", weight: 700, style: 'italic' }
  },
  taller: {
    label: 'Taller',
    description: 'Condensada de rótulo industrial, muy legible a distancia.',
    display: { family: "'Barlow Condensed', 'Arial Narrow', sans-serif", weight: 700 },
    script: { family: "'Barlow Condensed', 'Arial Narrow', sans-serif", weight: 700, style: 'normal' }
  }
}

export function isFontPairKey(v: unknown): v is FontPairKey {
  return typeof v === 'string' && (FONT_PAIR_KEYS as readonly string[]).includes(v)
}

/**
 * Par tipográfico de un bar. Sin `fonts` guardado, el kit de Comal Azul del repo conserva su par de siempre;
 * cualquier otro bar nace con la tipografía neutra. El kit es una bandera explícita (`brand.kit`) que solo
 * ponen la semilla y una migración: no se infiere de ninguna URL que el admin pueda escribir.
 * La regla vive solo aquí (`usesComalKit`): ProductRow también la usa.
 */
export function usesComalKit(brand?: { kit?: string | null } | null): boolean {
  return brand?.kit === 'comal'
}

export function resolveFontPair(brand?: { fonts?: string | null; kit?: string | null } | null): FontPairKey {
  if (isFontPairKey(brand?.fonts)) return brand.fonts
  return usesComalKit(brand) ? 'comal' : 'neutra'
}

/** Variables CSS de la marca del tenant, listas para el atributo style de <html> */
export function brandVars(colors?: BrandColors | null, fonts?: FontPairKey | null): Record<string, string> {
  const vars: Record<string, string> = {}
  if (fonts) {
    const pair = FONT_PAIRS[fonts]
    vars['--tenant-font-display'] = pair.display.family
    vars['--tenant-display-weight'] = String(pair.display.weight)
    vars['--tenant-font-script'] = pair.script.family
    vars['--tenant-script-weight'] = String(pair.script.weight)
    vars['--tenant-script-style'] = pair.script.style
  }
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
export function brandStyle(colors?: BrandColors | null, fonts?: FontPairKey | null): string {
  return Object.entries(brandVars(colors, fonts))
    .map(([k, v]) => `${k}:${v}`)
    .join(';')
}
