/** Texto sin tildes y en minúsculas, para buscar ("Jalapeño" → "jalapeno") */
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/** Identificador estable a partir de un nombre ("Mojito tropical" → "mojito-tropical") */
export function slugText(text: string): string {
  return foldText(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

/** Primer carácter visible (grafema): un emoji o una letra con tilde combinada no se parte a la mitad */
export function firstGrapheme(text: string): string {
  const t = text.trim()
  if (!t) return ''
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const first = new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(t)[Symbol.iterator]().next()
    return first.done ? '' : first.value.segment
  }
  return Array.from(t)[0] ?? ''
}

/** Iniciales para un avatar ("Camila Pérez (mesera)" → "CP"); seguras con emoji y el mismo texto en servidor y cliente */
export function initialsOf(name: string, max = 2): string {
  return name
    .replace(/\s*\([^)]*\)\s*$/, '')
    .split(/\s+/)
    .map(firstGrapheme)
    .filter(Boolean)
    .slice(0, max)
    .join('')
    .toUpperCase()
}

/**
 * Cómo se nombra una cuenta en la UI del personal: «Mesa 4», «Barra · Juan» o «Para llevar #L-12».
 * `label` es el número de mesa o el nombre de la cuenta en barra.
 */
export function accountLabel(channel: string, label?: string | null, number?: number | null): string {
  // `qr` es una mesa que abrió el cliente desde el QR
  if (channel === 'mesa' || channel === 'qr') return `Mesa ${label ?? ''}`.trim()
  if (channel === 'barra') return label ? `Barra · ${label}` : 'Barra'
  return number ? `Para llevar #L-${number}` : 'Para llevar'
}
