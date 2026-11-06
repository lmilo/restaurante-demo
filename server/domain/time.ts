/** Fechas en la zona del tenant (America/Bogota por defecto: UTC-5 sin horario de verano). */

function localParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).formatToParts(date)
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value)
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute'), s: get('second') }
}

/** Minutos que la zona va por delante de UTC (Bogotá: -300) */
export function tzOffsetMinutes(date: Date, timeZone: string): number {
  const p = localParts(date, timeZone)
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s)
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000)
}

/** Inicio del día local que contiene `date`, más `addDays` días */
export function startOfLocalDay(date: Date, timeZone: string, addDays = 0): Date {
  const p = localParts(date, timeZone)
  const utcMidnight = Date.UTC(p.y, p.m - 1, p.d + addDays)
  return new Date(utcMidnight - tzOffsetMinutes(new Date(utcMidnight), timeZone) * 60000)
}

/** Agotado manual: dura hasta el inicio del día siguiente, hora local */
export function nextLocalMidnight(date: Date, timeZone: string): Date {
  return startOfLocalDay(date, timeZone, 1)
}

/** 'YYYY-MM-DD' del día local */
export function localDateKey(date: Date, timeZone: string): string {
  const p = localParts(date, timeZone)
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
}

export function localHour(date: Date, timeZone: string): number {
  return localParts(date, timeZone).h
}

/** Desfase ISO de la zona en esa fecha: '-05:00' en Bogotá */
export function isoOffset(date: Date, timeZone: string): string {
  const min = tzOffsetMinutes(date, timeZone)
  const abs = Math.abs(min)
  return `${min < 0 ? '-' : '+'}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
}

/** ¿Es una zona IANA que Intl reconoce? ('Bogota' no; 'America/Bogota' sí) */
export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    // Intl lanza RangeError con zonas desconocidas: es justo la respuesta «no»
    return false
  }
}
