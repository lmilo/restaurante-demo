/** Cronómetros y horas en la zona del negocio */

/** Segundos → "mm:ss" (o "h:mm:ss" desde una hora). Nunca negativo */
export function formatElapsed(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(sec).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export type UrgencyLevel = 'ok' | 'warn' | 'late'

/** Misma regla que el servidor (domain/kitchen.ts): atención desde warnMin, tarde desde lateMin */
export function urgencyFor(seconds: number, thresholds: { warnMin: number; lateMin: number }): UrgencyLevel {
  const min = seconds / 60
  if (min >= thresholds.lateMin) return 'late'
  if (min >= thresholds.warnMin) return 'warn'
  return 'ok'
}

/** ISO → "12:40" en la zona del negocio (por defecto America/Bogota) */
export function formatClock(iso: string | Date, timeZone = 'America/Bogota'): string {
  return new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(new Date(iso))
}
