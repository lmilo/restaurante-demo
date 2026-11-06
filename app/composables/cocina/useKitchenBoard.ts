import type { AllDayResponse, KitchenStation, KitchenTicket, KitchenTicketsResponse, StaffMember } from '~~/shared/types/api'
import type { DomainEvent } from '~~/shared/types'
import { useStream } from '~/composables/useStream'

/**
 * Estado de la pantalla de cocina (solo lectura). Un stream, tres lecturas:
 * tickets (ya traen lo recogido y la mesera), all-day y carta (disponibilidad).
 */

export interface TicketExtra {
  waiter: string | null
  /** Platos de este envío y estación que ya se recogieron */
  picked: { name: string; qty: number }[]
}

export interface AvailabilityEntry {
  id: string
  name: string
  kind: 'soldout' | 'portions'
  portions: number | null
}

export interface BoardNotice {
  id: number
  text: string
}

const NOTICE_MS = 5000
const DEBOUNCE_MS = 150

export function slugify(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

/** Estación pedida por ruta o query: id, nombre o slug; sin dato, la de más tickets activos (empate: la de menor orden) */
export function pickStation(stations: KitchenStation[], wanted: string | null | undefined, counts: Record<string, number> = {}) {
  if (!stations.length) return null
  const sorted = [...stations].sort((a, b) => a.sort - b.sort)
  if (!wanted) return sorted.reduce((best, s) => ((counts[s.id] ?? 0) > (counts[best.id] ?? 0) ? s : best), sorted[0]!)
  const w = slugify(wanted)
  return sorted.find((s) => s.id === wanted || slugify(s.name) === w) ?? sorted[0]!
}

export function useKitchenBoard(wanted: MaybeRefOrGetter<string | null | undefined>) {
  const { api } = useApi()

  const stations = ref<KitchenStation[]>([])
  /** Tickets activos por estación: elige la TV sin parámetro y avisa de lo que hay en las otras */
  const counts = ref<Record<string, number>>({})
  const autoId = ref<string | null>(null)
  const auto = computed(() => !toValue(wanted))
  const station = computed(() => {
    if (auto.value && autoId.value) return stations.value.find((s) => s.id === autoId.value) ?? pickStation(stations.value, null, counts.value)
    return pickStation(stations.value, toValue(wanted), counts.value)
  })
  const others = computed(() =>
    [...stations.value]
      .sort((a, b) => a.sort - b.sort)
      .filter((s) => s.id !== station.value?.id && (counts.value[s.id] ?? 0) > 0)
      .map((s) => ({ id: s.id, name: s.name, count: counts.value[s.id]! }))
  )
  const tickets = shallowRef<KitchenTicket[]>([])
  const thresholds = ref<{ warnMin: number; lateMin: number }>({ warnMin: 8, lateMin: 15 })
  const allDay = shallowRef<AllDayResponse['items']>([])
  const availability = shallowRef<AvailabilityEntry[]>([])
  const extras = shallowRef<Map<string, TicketExtra>>(new Map())
  const staff = ref<Map<string, string>>(new Map())
  const loaded = ref(false)
  const notice = ref<BoardNotice | null>(null)

  let wasAvailable = new Map<string, boolean>()
  let noticeSeq = 0
  let noticeTimer: ReturnType<typeof setTimeout> | null = null

  function showNotice(text: string) {
    notice.value = { id: ++noticeSeq, text }
    if (noticeTimer) clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => (notice.value = null), NOTICE_MS)
  }

  // Sin asignar el resultado de api() directo a refs tipadas (UI.md §6, trampa de TS)
  async function fetchStations() {
    const r = await api('/api/kitchen/stations', { toast: false })
    return r
  }
  async function fetchStaff() {
    const r = await api('/api/auth/staff', { toast: false })
    return r
  }
  async function fetchTickets(stationId: string) {
    const r = await api('/api/kitchen/tickets', { query: { stationId }, toast: false })
    return r
  }
  async function fetchAllDay(stationId: string) {
    const r = await api('/api/kitchen/all-day', { query: { stationId }, toast: false })
    return r
  }
  async function fetchMenu() {
    const r = await api('/api/menu', { toast: false })
    return r
  }
  async function refreshCounts() {
    const list = stations.value
    const next: Record<string, number> = {}
    await Promise.all(
      list.map(async (st) => {
        try {
          next[st.id] = (await fetchTickets(st.id)).tickets.length
        } catch {
          next[st.id] = counts.value[st.id] ?? 0
        }
      })
    )
    counts.value = next
    // Sin parámetro: la TV nunca queda en una estación vacía si otra tiene trabajo
    if (!auto.value) return
    const cur = station.value
    if (!cur || !next[cur.id]) autoId.value = pickStation(list, null, next)?.id ?? null
  }

  function buildExtras() {
    const map = new Map<string, TicketExtra>()
    for (const t of tickets.value) map.set(ticketKey(t), { waiter: t.waiterName, picked: t.pickedItems })
    extras.value = map
  }

  async function refreshTickets() {
    const st = station.value
    if (!st) return
    const [t, a] = await Promise.all([fetchTickets(st.id), fetchAllDay(st.id)])
    syncServerTime(t.serverTime)
    thresholds.value = t.thresholds
    tickets.value = (t as KitchenTicketsResponse).tickets
    allDay.value = a.items
    buildExtras()
    loaded.value = true
  }

  async function refreshMenu(announce = false) {
    const st = station.value
    const menu = await fetchMenu()
    const before = wasAvailable
    const next = new Map<string, boolean>()
    const list: AvailabilityEntry[] = []
    for (const c of menu.categories) {
      for (const p of c.products) {
        next.set(p.id, p.available)
        if (st && 'stationId' in p && p.stationId !== st.id) continue
        if (!p.available) list.push({ id: p.id, name: p.name, kind: 'soldout', portions: null })
        else if (p.portionsLeft !== null) list.push({ id: p.id, name: p.name, kind: 'portions', portions: p.portionsLeft })
      }
    }
    wasAvailable = next
    availability.value = list.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'es') : a.kind === 'soldout' ? -1 : 1))
    if (announce) {
      const fresh = list.find((e) => e.kind === 'soldout' && before.get(e.id) === true)
      if (fresh) return fresh
    }
    return null
  }

  async function refreshAll() {
    if (!stations.value.length) stations.value = await fetchStations()
    if (!staff.value.size) {
      try {
        staff.value = new Map((await fetchStaff()).users.map((u: StaffMember) => [u.id, u.name]))
      } catch {
        // useApi ya mostró el aviso; sin nombres el tablero solo omite «por <quién>» al agotar un producto
      }
    }
    await Promise.all([refreshTickets(), refreshMenu(), refreshCounts()])
  }

  // Un lote de eventos = una sola lectura (varios eventos llegan juntos en el replay)
  let pending: { tickets: boolean; menu: boolean; actor: string | null } | null = null
  let flushTimer: ReturnType<typeof setTimeout> | null = null

  async function flush() {
    const p = pending
    pending = null
    flushTimer = null
    if (!p) return
    const jobs: Promise<unknown>[] = []
    if (p.tickets) jobs.push(refreshTickets(), refreshCounts())
    if (p.menu) {
      jobs.push(
        refreshMenu(true).then((fresh) => {
          if (!fresh) return
          const who = p.actor ? staff.value.get(p.actor) : null
          showNotice(`${fresh.name} agotado${who ? ` por ${who}` : ''}`)
        })
      )
    }
    await Promise.allSettled(jobs)
  }

  function onEvent(e: DomainEvent) {
    const p = (pending ??= { tickets: false, menu: false, actor: null })
    if (e.type === 'product.availability_changed' || e.type === 'menu.updated') {
      p.menu = true
      p.actor = e.actorId
    } else {
      p.tickets = true
    }
    if (!flushTimer) flushTimer = setTimeout(flush, DEBOUNCE_MS)
  }

  // Sin parámetro se escuchan todas las estaciones: así se entera cuando otra recibe pedidos
  const channels = computed(() => {
    if (!station.value) return []
    const own = auto.value ? stations.value.map((s) => `kitchen:${s.id}` as const) : ([`kitchen:${station.value.id}`] as const)
    return [...own, 'menu'] as const
  })
  const stream = useStream(() => [...channels.value], {
    persistKey: 'cocina',
    immediate: false,
    onReady: () => void refreshAll(),
    onEvent
  })

  onMounted(async () => {
    try {
      stations.value = await fetchStations()
      await refreshCounts()
    } catch {
      // useApi ya mostró el aviso; el stream reintenta y `onReady` vuelve a pedir todo
    }
    if (station.value) stream.connect()
  })

  watch(
    () => station.value?.id,
    (id, prev) => {
      if (prev && id !== prev) {
        loaded.value = false
        tickets.value = []
        void refreshAll()
      }
    }
  )

  // Con una estación fija no se escuchan las demás: el aviso de "hay pedidos en otra estación" se refresca solo
  let countsTimer: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    countsTimer = setInterval(() => void refreshCounts(), 20_000)
  })
  onBeforeUnmount(() => {
    if (countsTimer) clearInterval(countsTimer)
    if (flushTimer) clearTimeout(flushTimer)
    if (noticeTimer) clearTimeout(noticeTimer)
  })

  const platesCount = computed(() => tickets.value.reduce((n, t) => n + t.items.reduce((m, i) => m + i.qty, 0), 0))

  return { stations, station, others, counts, tickets, thresholds, allDay, availability, extras, loaded, notice, stream, platesCount }
}

/** Clave estable de un ticket: un lote puede tocar varias estaciones */
export function ticketKey(t: Pick<KitchenTicket, 'batchId' | 'stationId'>) {
  return `${t.batchId}:${t.stationId}`
}

export const COURSE_NAME: Record<number, string> = { 1: 'Entrada', 2: 'Fuerte', 3: 'Postre' }
export const courseName = (n: number) => COURSE_NAME[n] ?? `Curso ${n}`

/** "mm:ss" sin pasar a horas (una columna de TV no da para "1:01:07"): 61:07, y 99:59 de techo */
export function formatTimer(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds))
  if (s >= 100 * 60) return '99:59+'
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
