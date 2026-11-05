/** Utilidades puras del panel /plataforma (sin DOM): slug, dinero, fechas y textos de WhatsApp */

/** «Bar La 70 · Éxito» → «bar-la-70-exito». Cabe en SLUG_RE (2 a 41 caracteres, sin guion al borde) */
export function barSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 41)
    .replace(/-+$/, '')
}

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,40}$/

const pesosFmt = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })

/** 150000 → «$150.000» (el panel va sin espacio, como en los precios de PLANES.md) */
export function pesos(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return `${value < 0 ? '-' : ''}$${pesosFmt.format(Math.abs(Math.round(value)))}`
}

/** «$150.000» o «150000» escrito por una persona → 150000 (null si no hay cifra) */
export function parsePesos(text: string): number | null {
  const digits = text.replace(/[^\d]/g, '')
  return digits ? Number(digits) : null
}

/** «Hace 3 h», «Hace 2 días»; sin fecha → «Nunca» */
export function haceCuanto(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'Nunca'
  const ms = now - new Date(iso).getTime()
  if (ms < 60_000) return 'Ahora'
  const min = Math.floor(ms / 60_000)
  if (min < 60) return `Hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `Hace ${h} h`
  const d = Math.floor(h / 24)
  if (d < 60) return `Hace ${d} ${d === 1 ? 'día' : 'días'}`
  return `Hace ${Math.floor(d / 30)} meses`
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** '2026-11-05' → «5 nov 2026» sin pasar por la zona horaria del navegador */
export function fechaCorta(ymd: string | null | undefined): string {
  if (!ymd) return '—'
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return '—'
  return `${d} ${MESES[m - 1]} ${y}`
}

/** Solo dígitos para wa.me; un número de 10 dígitos sin indicativo se toma como colombiano (57) */
export function whatsappDigits(phone: string | null | undefined): string {
  const d = (phone ?? '').replace(/\D/g, '')
  if (!d) return ''
  return d.length === 10 ? `57${d}` : d
}

/** Enlace wa.me con el texto codificado; sin teléfono abre WhatsApp para elegir el contacto */
export function whatsappUrl(phone: string | null | undefined, text: string): string {
  return `https://wa.me/${whatsappDigits(phone)}?text=${encodeURIComponent(text)}`
}

/** Mensaje de activación en la voz de BRAND.md: tú, corto, sin emojis */
export function activationMessage(opts: { contactName?: string | null; senderName?: string | null; barName: string; url: string }): string {
  const first = opts.contactName?.trim().split(/\s+/)[0]
  const sender = opts.senderName?.trim().split(/\s+/)[0]
  const soy = sender ? `soy ${sender} de Otra Ronda` : 'te escribimos de Otra Ronda'
  const hola = first ? `Hola ${first}, ${soy}.` : `Hola, ${soy}.`
  return `${hola} Este es el enlace para activar ${opts.barName}: ${opts.url}\nCrea tu PIN y queda listo. Vence en 48 horas; si se pasa, te mando otro.`
}

/** Mensaje con el código para autorizar un equipo nuevo */
export function enrollMessage(opts: { barName: string; code: string; url: string }): string {
  return `Para autorizar el equipo en ${opts.barName}, abre ${opts.url} o escribe el código ${opts.code}. Vence en 10 minutos.`
}

/** La API arma las URLs con el origin de la petición; el panel las muestra con el del navegador (túnel, LAN o dominio) */
export function rebaseUrl(url: string, origin: string): string {
  const u = new URL(url, origin)
  return `${origin.replace(/\/$/, '')}${u.pathname}${u.search}`
}
