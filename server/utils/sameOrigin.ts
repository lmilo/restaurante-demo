import type { H3Event } from 'h3'

function hostOf(url: string): string | null {
  try {
    return new URL(url).host.toLowerCase()
  } catch {
    // URL mal formada (Origin/Referer inválido): se trata como «sin host» y la comprobación falla cerrada
    return null
  }
}

/**
 * ¿La petición viene de una página de este mismo host?
 * - `missing`: sin Origin ni Referer (curl, scripts, servidores).
 * - `mismatch`: lo trae y es otro host.
 * Detrás de un túnel o proxy el Host (o X-Forwarded-Host) es el dominio público, así que sigue coincidiendo.
 */
export function originStatus(event: H3Event): 'same' | 'missing' | 'mismatch' {
  const source = getHeader(event, 'origin') ?? getHeader(event, 'referer')
  if (!source) return 'missing'
  const sourceHost = hostOf(source)
  const forwarded = getHeader(event, 'x-forwarded-host')?.split(',')[0]?.trim().toLowerCase()
  const allowed = [getHeader(event, 'host')?.toLowerCase(), forwarded].filter(Boolean)
  return sourceHost && allowed.includes(sourceHost) ? 'same' : 'mismatch'
}
