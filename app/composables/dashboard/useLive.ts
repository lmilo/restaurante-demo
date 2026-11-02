import type { KitchenStation, KitchenTicket, KitchenTicketsResponse, MenuResponse, OrderView, StaffMember, TablesResponse, TableView } from '~~/shared/types/api'
import { slugify } from '~/composables/cocina/useKitchenBoard'

/**
 * Panel «En vivo» del dashboard: lo que pasa ahora en cocina y en el salón, calculado en el
 * cliente con endpoints que ya existen (kitchen/tickets, tables, orders/:id, menu, auth/staff).
 * No tiene stream propio: la página le pasa el del dashboard (`live.refreshSoon()` por evento).
 *
 * Campos que harían falta del backend (hoy se rodean con lecturas extra):
 * - GET /api/tables: `order.openedBy` (mesera) y `order.lastSentAt` (último envío). Sin ellos se
 *   lee GET /api/orders/:id por cada mesa abierta (cacheado por firma de la orden).
 * - GET /api/dashboard/today: promedio enviado→recogido por estación (hoy se pondera por plato).
 */

/** «Otra ronda»: minutos sin pedir en una mesa con platos ya servidos */
export const ANOTHER_ROUND_MIN = 25

export type Urgency = 'ok' | 'warn' | 'late'

export interface LiveTicketRow {
  key: string
  orderId: string
  where: string
  waiter: string | null
  minutes: number
  urgency: Urgency
  held: boolean
  allergy: boolean
  plates: number
}

export interface LiveStation {
  id: string
  name: string
  slug: string
  open: number
  oldestMin: number | null
  late: number
  warn: number
  rows: LiveTicketRow[]
}

export interface LiveTableRow {
  tableId: string
  label: string
  minutes: number
  waiter: string | null
  detail?: string
}

export interface LiveWaiter {
  name: string
  tables: number
  plates: number
}

const signature = (t: TableView) =>
  t.order ? `${t.order.id}:${t.order.billRequestedAt}:${t.order.counts.draft}:${t.order.counts.inKitchen}:${t.order.counts.pickedUp}:${t.order.total}` : ''

export function useLive() {
  const { api } = useApi()
  const now = useNow()

  const loaded = ref(false)
  const failed = ref(false)
  const stations = shallowRef<KitchenStation[]>([])
  const tickets = shallowRef<KitchenTicket[]>([])
  const thresholds = ref({ warnMin: 8, lateMin: 15 })
  const tables = shallowRef<TableView[]>([])
  const staff = ref(new Map<string, string>())
  const productStation = ref(new Map<string, string>())
  /** Por orden: mesera y último envío (de GET /api/orders/:id), con la firma con que se leyó */
  const details = shallowRef(new Map<string, { sig: string; openedBy: string | null; lastSentAt: string | null }>())

  async function fetchTickets() {
    const r = await api('/api/kitchen/tickets', { toast: false })
    return r
  }
  async function fetchTables() {
    const r = await api('/api/tables', { toast: false })
    return r
  }
  async function fetchStations() {
    const r = await api('/api/kitchen/stations', { toast: false })
    return r
  }
  async function fetchStaff() {
    const r = await api('/api/auth/staff', { toast: false })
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

  async function loadStatic() {
    const [st, sf, menu] = await Promise.all([fetchStations(), fetchStaff().catch(() => null), fetchMenu().catch(() => null)])
    stations.value = st
    if (sf) staff.value = new Map((sf.users as StaffMember[]).map((u) => [u.id, u.name]))
    if (menu) {
      const m = new Map<string, string>()
      for (const c of (menu as MenuResponse).categories) for (const p of c.products) if ('stationId' in p && p.stationId) m.set(p.id, p.stationId as string)
      productStation.value = m
    }
  }

  async function loadDetails(list: TableView[]) {
    const next = new Map(details.value)
    const open = list.filter((t) => t.order && !t.parentTableId)
    const live = new Set(open.map((t) => t.order!.id))
    for (const id of next.keys()) if (!live.has(id)) next.delete(id)
    const stale = open.filter((t) => next.get(t.order!.id)?.sig !== signature(t))
    await Promise.all(
      stale.map(async (t) => {
        try {
          const o: OrderView = await fetchOrder(t.order!.id)
          const sent = o.items.flatMap((i) => [i.sentAt, i.firedAt]).filter((x): x is string => !!x)
          next.set(t.order!.id, {
            sig: signature(t),
            openedBy: o.openedBy,
            lastSentAt: sent.length ? sent.reduce((a, b) => (a > b ? a : b)) : null
          })
        } catch {
          // Una orden que se cobró entre las dos lecturas: la siguiente actualización la limpia
        }
      })
    )
    details.value = next
  }

  async function refresh() {
    try {
      if (!stations.value.length) await loadStatic()
      const [t, tb] = await Promise.all([fetchTickets(), fetchTables()])
      syncServerTime((t as KitchenTicketsResponse).serverTime)
      tickets.value = t.tickets
      thresholds.value = t.thresholds
      tables.value = (tb as TablesResponse).tables
      await loadDetails(tables.value)
      failed.value = false
    } catch {
      failed.value = true
    } finally {
      loaded.value = true
    }
  }

  let timer: ReturnType<typeof setTimeout> | null = null
  function refreshSoon() {
    if (timer) clearTimeout(timer)
    timer = setTimeout(refresh, 400)
  }
  onBeforeUnmount(() => timer && clearTimeout(timer))

  const minutesSince = (iso: string) => Math.max(0, Math.floor((now.value - Date.parse(iso)) / 60000))

  // ── Cocina ──────────────────────────────────────────────────────────
  const kitchen = computed<LiveStation[]>(() => {
    const t = thresholds.value
    return [...stations.value]
      .sort((a, b) => a.sort - b.sort)
      .map((s) => {
        const rows = tickets.value
          .filter((k) => k.stationId === s.id)
          .map<LiveTicketRow>((k) => {
            const secs = Math.max(0, Math.floor((now.value - Date.parse(k.startedAt)) / 1000))
            return {
              key: `${k.batchId}:${k.stationId}`,
              orderId: k.orderId,
              where: k.channel === 'llevar' || !k.tableLabel ? `Para llevar #${k.orderNumber}` : `Mesa ${k.tableLabel}`,
              waiter: k.waiterName,
              minutes: Math.floor(secs / 60),
              urgency: k.allHeld ? 'ok' : urgencyFor(secs, t),
              held: k.allHeld,
              allergy: k.hasAllergy,
              plates: k.items.reduce((n, i) => n + i.qty, 0)
            }
          })
          .sort((a, b) => b.minutes - a.minutes)
        const active = rows.filter((r) => !r.held)
        return {
          id: s.id,
          name: s.name,
          slug: slugify(s.name),
          open: rows.length,
          oldestMin: rows.length ? rows[0]!.minutes : null,
          late: active.filter((r) => r.urgency === 'late').length,
          warn: active.filter((r) => r.urgency === 'warn').length,
          rows
        }
      })
  })
  const kitchenOpen = computed(() => kitchen.value.reduce((n, s) => n + s.open, 0))

  /** Promedio de hoy enviado→recogido de una estación: media de sus platos ponderada por unidades */
  function stationAverage(stationId: string, byProduct: Array<{ productId: string; items: number; averageMinutes: number }> | undefined) {
    if (!byProduct?.length || !productStation.value.size) return null
    const mine = byProduct.filter((p) => productStation.value.get(p.productId) === stationId)
    const items = mine.reduce((n, p) => n + p.items, 0)
    return items ? mine.reduce((n, p) => n + p.averageMinutes * p.items, 0) / items : null
  }

  // ── Salón ───────────────────────────────────────────────────────────
  const waiterOf = (t: TableView) => {
    const id = details.value.get(t.order!.id)?.openedBy
    return (id && staff.value.get(id)) || null
  }
  const orders = computed(() => tables.value.filter((t) => t.order && !t.parentTableId))

  const noSend = computed<LiveTableRow[]>(() =>
    orders.value
      .filter((t) => !t.order!.billRequestedAt && t.order!.counts.inKitchen === 0 && t.order!.counts.pickedUp === 0)
      .map((t) => ({ tableId: t.id, label: t.label, minutes: minutesSince(t.order!.openedAt), waiter: waiterOf(t), detail: t.order!.counts.draft ? `${t.order!.counts.draft} sin enviar` : 'Sin pedido' }))
      .sort((a, b) => b.minutes - a.minutes)
  )
  const billWaiting = computed<LiveTableRow[]>(() =>
    orders.value
      .filter((t) => t.order!.billRequestedAt)
      .map((t) => ({ tableId: t.id, label: t.label, minutes: minutesSince(t.order!.billRequestedAt!), waiter: waiterOf(t), detail: formatMoney(t.order!.balance) }))
      .sort((a, b) => b.minutes - a.minutes)
  )
  const anotherRound = computed<LiveTableRow[]>(() =>
    orders.value
      .filter((t) => !t.order!.billRequestedAt && t.order!.counts.inKitchen === 0 && t.order!.counts.pickedUp > 0)
      .flatMap((t) => {
        const last = details.value.get(t.order!.id)?.lastSentAt
        if (!last) return []
        const minutes = minutesSince(last)
        return minutes >= ANOTHER_ROUND_MIN ? [{ tableId: t.id, label: t.label, minutes, waiter: waiterOf(t) }] : []
      })
      .sort((a, b) => b.minutes - a.minutes)
  )
  const waiters = computed<LiveWaiter[]>(() => {
    const map = new Map<string, LiveWaiter>()
    const get = (name: string) => map.get(name) ?? map.set(name, { name, tables: 0, plates: 0 }).get(name)!
    for (const t of orders.value) {
      const w = waiterOf(t)
      if (w) get(w).tables++
    }
    for (const k of tickets.value) if (k.waiterName) get(k.waiterName).plates += k.items.reduce((n, i) => n + i.qty, 0)
    return [...map.values()].sort((a, b) => b.tables - a.tables || b.plates - a.plates || a.name.localeCompare(b.name, 'es'))
  })
  const floorAlerts = computed(() => noSend.value.length + billWaiting.value.length + anotherRound.value.length)

  return {
    loaded, failed, thresholds, kitchen, kitchenOpen, stationAverage,
    noSend, billWaiting, anotherRound, waiters, floorAlerts, refresh, refreshSoon
  }
}
