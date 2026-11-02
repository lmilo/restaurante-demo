/**
 * Calendario del historial de demo: qué tan lleno estuvo el bar cada día y por qué.
 * Festivos de Colombia (Ley 51 de 1983, «Ley Emiliani»), quincenas, Halloween y partidos de Nacional.
 * Solo lo usa la semilla; no es lógica de negocio.
 */

export interface Match {
  /** Hora local de inicio */
  hour: number
  minute: number
  label: string
  /** Clásico o partido grande: el bar se llena */
  big: boolean
}

export interface DayProfile {
  key: string
  /** 0 = domingo */
  weekday: number
  openHour: number
  /** Hora de cierre (24 = medianoche) */
  closeHour: number
  /** Órdenes esperadas en el día, antes del ruido */
  volume: number
  holiday: string | null
  /** El día siguiente es festivo: la noche se estira como un sábado */
  eve: boolean
  payday: boolean
  halloween: boolean
  match: Match | null
  /** Promo del día según el post de 2026-03-22: lunes malteada, martes margarita, miércoles cubetazo */
  promo: 'lunes' | 'martes' | 'miercoles' | null
  /** Entre semana normal atiende una sola mesera */
  staffing: 'one' | 'both'
}

// Partidos de Nacional en la ventana de la demo (calendario de la Liga BetPlay II-2026; horas aproximadas)
const MATCHES: Record<string, Match> = {
  '2026-10-11': { hour: 16, minute: 5, label: 'Nacional vs Pasto', big: false },
  '2026-10-16': { hour: 20, minute: 0, label: 'Inter Bogotá vs Nacional', big: false },
  '2026-10-20': { hour: 20, minute: 5, label: 'Cúcuta vs Nacional', big: false },
  '2026-10-25': { hour: 20, minute: 10, label: 'Clásico paisa: Nacional vs Medellín', big: true },
  '2026-11-01': { hour: 18, minute: 10, label: 'Bucaramanga vs Nacional', big: false },
  '2026-11-04': { hour: 20, minute: 30, label: 'Nacional vs Pereira', big: false },
  '2026-11-08': { hour: 15, minute: 30, label: 'Nacional vs Once Caldas', big: false }
}

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10)
const addDays = (key: string, n: number) => {
  const d = new Date(`${key}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const weekdayOf = (key: string) => new Date(`${key}T12:00:00Z`).getUTCDay()
/** Ley Emiliani: el festivo se corre al lunes siguiente si no cae en lunes */
const nextMonday = (key: string) => addDays(key, (8 - weekdayOf(key)) % 7)

/** Domingo de Pascua (algoritmo de Meeus/Butcher) */
function easter(y: number): string {
  const a = y % 19
  const b = Math.floor(y / 100)
  const c = y % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return iso(y, month, day)
}

const holidayCache = new Map<number, Map<string, string>>()
export function colombianHolidays(y: number): Map<string, string> {
  const cached = holidayCache.get(y)
  if (cached) return cached
  const out = new Map<string, string>()
  const fixed: [number, number, string][] = [
    [1, 1, 'Año Nuevo'], [5, 1, 'Día del Trabajo'], [7, 20, 'Independencia'],
    [8, 7, 'Batalla de Boyacá'], [12, 8, 'Inmaculada Concepción'], [12, 25, 'Navidad']
  ]
  const moved: [number, number, string][] = [
    [1, 6, 'Reyes Magos'], [3, 19, 'San José'], [6, 29, 'San Pedro y San Pablo'], [8, 15, 'Asunción'],
    [10, 12, 'Día de la Raza'], [11, 1, 'Todos los Santos'], [11, 11, 'Independencia de Cartagena']
  ]
  for (const [m, d, name] of fixed) out.set(iso(y, m, d), name)
  for (const [m, d, name] of moved) out.set(nextMonday(iso(y, m, d)), name)
  const e = easter(y)
  out.set(addDays(e, -3), 'Jueves Santo')
  out.set(addDays(e, -2), 'Viernes Santo')
  out.set(nextMonday(addDays(e, 39)), 'Ascensión')
  out.set(nextMonday(addDays(e, 60)), 'Corpus Christi')
  out.set(nextMonday(addDays(e, 68)), 'Sagrado Corazón')
  holidayCache.set(y, out)
  return out
}

const holidayOf = (key: string) => colombianHolidays(Number(key.slice(0, 4))).get(key) ?? null

/** Quincena: el 15 y el último día del mes; si cae en fin de semana o festivo, se paga el hábil anterior */
function isPayday(key: string): boolean {
  const [y, m] = key.split('-').map(Number) as [number, number]
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return [15, last].some((d) => {
    let k = iso(y, m, d)
    while (weekdayOf(k) === 0 || weekdayOf(k) === 6 || holidayOf(k)) k = addDays(k, -1)
    return k === key
  })
}

// Domingo..sábado: lunes y martes flojos, miércoles de cubetazo, viernes y sábado llenos
const BASE = [30, 12, 16, 22, 22, 38, 44]

export function dayProfile(key: string): DayProfile {
  const weekday = weekdayOf(key)
  const holiday = holidayOf(key)
  const eve = Boolean(holidayOf(addDays(key, 1)))
  const payday = isPayday(key)
  const afterPayday = isPayday(addDays(key, -1))
  const halloween = key.slice(5) === '10-31'
  const match = MATCHES[key] ?? null
  const dom = Number(key.slice(8))

  let volume = holiday ? 34 : BASE[weekday]!
  // Domingo de puente: la gente sale como un sábado porque mañana no trabaja
  if (eve && (weekday === 0 || holiday)) volume = 40
  else if (eve) volume *= 1.25
  if (payday) volume *= 1.2
  else if (afterPayday) volume *= 1.1
  // Semana antes de la quincena: la plata no alcanza (solo entre semana)
  else if (weekday >= 1 && weekday <= 4 && ((dom >= 9 && dom <= 13) || dom >= 24)) volume *= 0.9
  if (halloween) volume *= 1.45
  if (match) volume *= match.big ? 1.5 : 1.2

  const weekend = weekday === 0 || weekday === 6 || Boolean(holiday)
  const openHour = weekday === 0 || holiday ? 12 : weekday === 6 ? 13 : 15
  const lateNight = weekday === 5 || weekday === 6 || eve || halloween
  let closeHour = lateNight ? 24 : weekday === 0 || holiday ? 22 : 23
  // Partido de noche: no se cierra hasta que la gente lo termina de comentar
  if (match) closeHour = Math.min(24, Math.max(closeHour, Math.ceil((match.hour * 60 + match.minute + 160) / 60)))

  return {
    key,
    weekday,
    openHour,
    closeHour,
    volume,
    holiday,
    eve,
    payday,
    halloween,
    match,
    promo: weekday === 1 ? 'lunes' : weekday === 2 ? 'martes' : weekday === 3 ? 'miercoles' : null,
    staffing: weekend || lateNight || payday || match || volume >= 28 ? 'both' : 'one'
  }
}

/** Peso de llegada de clientes por hora: tarde tranquila, pico de 7 a 10 p. m. y el arranque del partido */
export function hourWeight(p: DayProfile, hour: number): number {
  // Último día del puente (festivo, o domingo sin festivo al otro día): la gente sale de tarde
  // al centro comercial y se va temprano porque mañana se trabaja
  const lastDayOff = (p.holiday || p.weekday === 0) && !p.eve
  let w: number
  if (lastDayOff) w = hour < 14 ? 6 : hour < 19 ? 10 : hour < 21 ? 5 : 2
  else w = hour < 17 ? (p.weekday === 6 || p.eve ? 4 : 2) : hour < 19 ? 5 : hour < 22 ? 9 : 5
  if (p.match && hour >= p.match.hour - 1 && hour <= p.match.hour + 1) w *= p.match.big ? 3 : 2.2
  if (p.halloween && hour >= 20) w *= 1.6
  return w
}
