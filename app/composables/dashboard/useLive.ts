import type { KitchenStation, KitchenTicket, KitchenTicketsResponse, MenuResponse, TablesResponse } from '~~/shared/types/api'
import { slugify } from '~/composables/cocina/useKitchenBoard'

/**
 * Panel «En vivo» del dashboard: lo que pasa ahora en barra, cocina y salón, calculado en el
 * cliente con dos lecturas por actualización (kitchen/tickets y tables; la mesera y el último
 * envío ya vienen en `order.openedBy` y `order.lastSentAt`, sin una petición por mesa).
 * No tiene stream propio: la página le pasa el del dashboard (`live.refreshSoon()` por evento).
 *
 * Pendiente del backend: GET /api/dashboard/today con el promedio enviado→recogido por estación
 * (hoy se pondera por plato con la estación de cada producto de la carta).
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
  key: string
  /** «Mesa 4» o «Barra · Juan» */
  where: string
  /** Query de /mesera que abre esa cuenta */
  query: Record<string, string>
  minutes: number
  waiter: string | null
  detail?: string
}

export interface LiveWaiter {
  name: string
  tables: number
  plates: number
}

type OpenOrder = NonNullable<TablesResponse['tables'][number]['order']>
/** Una cuenta abierta del salón: mesa o barra, con su enlace */
interface OpenAccount { key: string; where: string; query: Record<string, string>; order: OpenOrder }

export function useLive() {
  const { api } = useApi()
  const now = useNow()

  const loaded = ref(false)
  const failed = ref(false)
  const stations = shallowRef<KitchenStation[]>([])
  const tickets = shallowRef<KitchenTicket[]>([])
  const thresholds = ref({ warnMin: 8, lateMin: 15 })
  const floor = shallowRef<TablesResponse | null>(null)
  const productStation = ref(new Map<string, string>())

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
  async function fetchMenu() {
    const r = await api('/api/menu', { toast: false })
    return r
  }

  async function loadStatic() {
    const [st, menu] = await Promise.all([fetchStations(), fetchMenu().catch(() => null)])
    stations.value = st
    if (menu) {
      const m = new Map<string, string>()
      for (const c of (menu as MenuResponse).categories) for (const p of c.products) if ('stationId' in p && p.stationId) m.set(p.id, p.stationId as string)
      productStation.value = m
    }
  }

  async function refresh() {
    try {
      if (!stations.value.length) await loadStatic()
      const [t, tb] = await Promise.all([fetchTickets(), fetchTables()])
      syncServerTime((t as KitchenTicketsResponse).serverTime)
      tickets.value = t.tickets
      thresholds.value = t.thresholds
      floor.value = tb as TablesResponse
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
              where: k.channel === 'barra' ? `Barra · ${k.tabName}` : k.channel === 'llevar' || !k.tableLabel ? `Para llevar #${k.orderNumber}` : `Mesa ${k.tableLabel}`,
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

  // ── Salón (mesas y cuentas en barra) ────────────────────────────────
  const accounts = computed<OpenAccount[]>(() => [
    ...(floor.value?.tables ?? [])
      .filter((t) => t.order && !t.parentTableId)
      .map((t) => ({ key: t.id, where: `Mesa ${t.label}`, query: { mesa: t.id }, order: t.order! })),
    ...(floor.value?.tabs ?? []).map((b) => ({ key: b.order.id, where: `Barra · ${b.tabName}`, query: { barra: b.order.id }, order: b.order }))
  ])
  const row = (a: OpenAccount, minutes: number, detail?: string): LiveTableRow => ({
    key: a.key, where: a.where, query: a.query, minutes, waiter: a.order.openedBy.name ?? null, ...(detail ? { detail } : {})
  })

  const noSend = computed<LiveTableRow[]>(() =>
    accounts.value
      .filter((a) => !a.order.billRequestedAt && a.order.counts.inKitchen === 0 && a.order.counts.pickedUp === 0)
      .map((a) => row(a, minutesSince(a.order.openedAt), a.order.counts.draft ? `${a.order.counts.draft} sin enviar` : 'Sin pedido'))
      .sort((a, b) => b.minutes - a.minutes)
  )
  const billWaiting = computed<LiveTableRow[]>(() =>
    accounts.value
      .filter((a) => a.order.billRequestedAt)
      .map((a) => row(a, minutesSince(a.order.billRequestedAt!), formatMoney(a.order.balance)))
      .sort((a, b) => b.minutes - a.minutes)
  )
  const anotherRound = computed<LiveTableRow[]>(() =>
    accounts.value
      .filter((a) => !a.order.billRequestedAt && a.order.counts.inKitchen === 0 && a.order.counts.pickedUp > 0 && a.order.lastSentAt)
      .flatMap((a) => {
        const minutes = minutesSince(a.order.lastSentAt!)
        return minutes >= ANOTHER_ROUND_MIN ? [row(a, minutes)] : []
      })
      .sort((a, b) => b.minutes - a.minutes)
  )
  const waiters = computed<LiveWaiter[]>(() => {
    const map = new Map<string, LiveWaiter>()
    const get = (name: string) => map.get(name) ?? map.set(name, { name, tables: 0, plates: 0 }).get(name)!
    for (const a of accounts.value) {
      const w = a.order.openedBy.name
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
