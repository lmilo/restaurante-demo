import type { AllDayResponse, KitchenStation, KitchenTicket, KitchenTicketsResponse, OrderView, StaffMember } from '~~/shared/types/api'
import type { DomainEvent } from '~~/shared/types'
import { useStream } from '~/composables/useStream'

/**
 * Estado de la pantalla de cocina (solo lectura). Un stream, cuatro lecturas:
 * tickets, all-day, carta (disponibilidad) y las órdenes de los tickets vivos
 * (el ticket parcial necesita saber cuántos platos ya salieron y quién abrió la orden).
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

/** Estación pedida por ruta o query: id, nombre o slug; sin dato, la primera (Cocina) */
export function pickStation(stations: KitchenStation[], wanted: string | null | undefined) {
  if (!stations.length) return null
  const sorted = [...stations].sort((a, b) => a.sort - b.sort)
  if (!wanted) return sorted[0]!
  const w = slugify(wanted)
  return sorted.find((s) => s.id === wanted || slugify(s.name) === w) ?? sorted[0]!
}

export function useKitchenBoard(wanted: MaybeRefOrGetter<string | null | undefined>) {
  const { api } = useApi()

  const stations = ref<KitchenStation[]>([])
  const station = computed(() => pickStation(stations.value, toValue(wanted)))
  const tickets = shallowRef<KitchenTicket[]>([])
  const thresholds = ref<{ warnMin: number; lateMin: number }>({ warnMin: 8, lateMin: 15 })
  const allDay = shallowRef<AllDayResponse['items']>([])
  const availability = shallowRef<AvailabilityEntry[]>([])
  const extras = shallowRef<Map<string, TicketExtra>>(new Map())
  const staff = ref<Map<string, string>>(new Map())
  const loaded = ref(false)
  const notice = ref<BoardNotice | null>(null)

  const orders = new Map<string, OrderView>()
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
  async function fetchOrder(id: string) {
    const r = await api(`/api/orders/${id}`, { toast: false })
    return r
  }

  function buildExtras() {
    const map = new Map<string, TicketExtra>()
    for (const t of tickets.value) {
      const order = orders.get(t.orderId)
      const picked = (order?.items ?? [])
        .filter((i) => i.status === 'picked_up' && i.sendBatchId === t.batchId && i.stationId === t.stationId)
        .map((i) => ({ name: i.name, qty: i.qty }))
      map.set(ticketKey(t), { waiter: order ? (staff.value.get(order.openedBy) ?? null) : null, picked })
    }
    extras.value = map
  }

  async function refreshOrders(ids: string[]) {
    await Promise.all(
      ids.map(async (id) => {
        try {
          orders.set(id, await fetchOrder(id))
        } catch {
          orders.delete(id)
        }
      })
    )
    const live = new Set(tickets.value.map((t) => t.orderId))
    for (const id of orders.keys()) if (!live.has(id)) orders.delete(id)
    buildExtras()
  }

  async function refreshTickets(dirtyOrders?: string[]) {
    const st = station.value
    if (!st) return
    const [t, a] = await Promise.all([fetchTickets(st.id), fetchAllDay(st.id)])
    syncServerTime(t.serverTime)
    thresholds.value = t.thresholds
    tickets.value = (t as KitchenTicketsResponse).tickets
    allDay.value = a.items
    const need = tickets.value.map((x) => x.orderId).filter((id, i, arr) => arr.indexOf(id) === i && (!orders.has(id) || !dirtyOrders || dirtyOrders.includes(id)))
    await refreshOrders(need)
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
      } catch {}
    }
    await Promise.all([refreshTickets(), refreshMenu()])
  }

  // Un lote de eventos = una sola lectura (varios eventos llegan juntos en el replay)
  let pending: { tickets: boolean; menu: boolean; orders: Set<string>; actor: string | null } | null = null
  let flushTimer: ReturnType<typeof setTimeout> | null = null

  async function flush() {
    const p = pending
    pending = null
    flushTimer = null
    if (!p) return
    const jobs: Promise<unknown>[] = []
    if (p.tickets) jobs.push(refreshTickets([...p.orders]))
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
    const p = (pending ??= { tickets: false, menu: false, orders: new Set(), actor: null })
    if (e.type === 'product.availability_changed' || e.type === 'menu.updated') {
      p.menu = true
      p.actor = e.actorId
    } else {
      p.tickets = true
      if (e.orderId) p.orders.add(e.orderId)
    }
    if (!flushTimer) flushTimer = setTimeout(flush, DEBOUNCE_MS)
  }

  const channels = computed(() => (station.value ? ([`kitchen:${station.value.id}`, 'menu'] as const) : []))
  const stream = useStream(() => [...channels.value], {
    persistKey: 'cocina',
    immediate: false,
    onReady: () => void refreshAll(),
    onEvent
  })

  onMounted(async () => {
    try {
      stations.value = await fetchStations()
    } catch {}
    if (station.value) stream.connect()
  })

  watch(
    () => station.value?.id,
    (id, prev) => {
      if (prev && id !== prev) {
        loaded.value = false
        tickets.value = []
        orders.clear()
        void refreshAll()
      }
    }
  )

  onBeforeUnmount(() => {
    if (flushTimer) clearTimeout(flushTimer)
    if (noticeTimer) clearTimeout(noticeTimer)
  })

  const platesCount = computed(() => tickets.value.reduce((n, t) => n + t.items.reduce((m, i) => m + i.qty, 0), 0))

  return { stations, station, tickets, thresholds, allDay, availability, extras, loaded, notice, stream, platesCount }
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
