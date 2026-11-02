const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function hostOf(url: string): string | null {
  try {
    return new URL(url).host.toLowerCase()
  } catch {
    return null
  }
}

/**
 * Defensa CSRF para las rutas que cambian estado: si el navegador manda Origin (o,
 * sin Origin, Referer) debe ser el mismo host al que se hace la petición. Detrás de
 * un túnel el Host es el dominio del túnel, así que sigue coincidiendo. Sin ninguno
 * de los dos (curl, tests, servidores) se permite: ahí no hay cookie ajena que abusar.
 */
export default defineEventHandler((event) => {
  if (!MUTATING.has(event.method)) return
  const origin = getHeader(event, 'origin')
  const referer = getHeader(event, 'referer')
  const source = origin ?? referer
  if (!source) return
  const sourceHost = hostOf(source)
  const forwarded = getHeader(event, 'x-forwarded-host')?.split(',')[0]?.trim().toLowerCase()
  const allowed = [getHeader(event, 'host')?.toLowerCase(), forwarded].filter(Boolean)
  if (sourceHost && allowed.includes(sourceHost)) return
  throw createError({
    statusCode: 403,
    statusMessage: 'forbidden',
    message: 'Origen no permitido',
    data: { code: 'origin_mismatch' }
  })
})
