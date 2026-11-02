/**
 * Navegación de la app de mesera: mapa → mesa → carta como entradas reales del historial
 * (`?mesa=…` | `?barra=…` | `?llevar=…`, `&vista=carta`). El botón atrás del teléfono navega entre vistas en vez
 * de sacar a la mesera de la app, y una recarga vuelve a la misma pantalla.
 *
 * Tocar una mesa libre lleva directo a la carta: la orden se crea al enviar (el comando de la cola
 * la abre con el mismo id; si otra mesera la abrió antes, el pedido se suma a esa orden).
 */
import type { OpenOrderSummary, TableView, TablesResponse } from '~~/shared/types/api'
import type { MeseraState } from '~/composables/mesera/useMesera'
import type { OutboxCommand } from '~/composables/mesera/useOutbox'

export type View = 'map' | 'detail' | 'menu'

export interface Target {
  tableId: string | null
  orderId: string
  /** La orden ya existe en el servidor */
  exists: boolean
  channel: 'mesa' | 'llevar' | 'barra'
  /** Número de mesa, «Para llevar» o el nombre de la cuenta en barra */
  label: string
}

export type BarTab = TablesResponse['tabs'][number]

const OWN_KEYS = ['mesa', 'llevar', 'barra', 'vista']

export function useMeseraNavigation(mesera: MeseraState, outboxCommands: Ref<OutboxCommand[]>) {
  const route = useRoute()
  const router = useRouter()

  const view = ref<View>('map')
  const target = ref<Target | null>(null)
  const maxSeats = ref(6)
  const seat = ref('')
  /** Nombre del plato agotado que se está cambiando (aviso en la carta) */
  const replaceName = ref<string | null>(null)

  // Una orden que aún no existe en el servidor conserva su id mientras la mesera está en la pantalla
  const draftIds = new Map<string, string>()
  /** Posición en el historial donde quedó cada vista: volver a una que está detrás es retroceder, no apilar */
  const positions: Partial<Record<View, number>> = {}
  const historyPos = () => (import.meta.client ? ((window.history.state?.position as number | undefined) ?? 0) : 0)

  function queryFor(v: View, t: Target | null) {
    const q: Record<string, string> = {}
    for (const [k, val] of Object.entries(route.query)) if (!OWN_KEYS.includes(k) && typeof val === 'string') q[k] = val
    if (v !== 'map' && t) {
      if (t.tableId) q.mesa = t.tableId
      else if (t.channel === 'barra') q.barra = t.orderId
      else q.llevar = t.orderId
      if (v === 'menu') q.vista = 'carta'
    }
    return q
  }

  function navigate(v: View) {
    const here = historyPos()
    const back = positions[v]
    view.value = v
    if (v !== 'menu' && back !== undefined && back < here && (v === 'map' || queryFor(v, target.value).mesa === route.query.mesa)) {
      router.go(back - here)
      return
    }
    const q = queryFor(v, target.value)
    if (JSON.stringify(q) !== JSON.stringify(route.query)) void router.push({ query: q })
  }

  function resolveTable(t: TableView) {
    return t.parentTableId ? (mesera.floorTables.value.find((x) => x.id === t.parentTableId) ?? t) : t
  }

  function setTableTarget(clicked: TableView) {
    const t = resolveTable(clicked)
    const queued = outboxCommands.value.find((c) => c.tableId === t.id)
    if (!draftIds.has(t.id)) draftIds.set(t.id, uuidv7())
    target.value = {
      tableId: t.id,
      orderId: t.order?.id ?? queued?.orderId ?? draftIds.get(t.id)!,
      exists: !!t.order,
      channel: 'mesa',
      label: t.label
    }
    maxSeats.value = t.seats
    seat.value = ''
  }

  /** Mesa sin orden ni pedido guardado: no hay nada que ver en el detalle */
  const isNew = computed(() => !!target.value && !target.value.exists && !outboxCommands.value.some((c) => c.orderId === target.value?.orderId))

  /** Lleva la pantalla a lo que dice la URL (atrás/adelante del navegador o recarga) */
  function applyQuery() {
    const mesa = typeof route.query.mesa === 'string' ? route.query.mesa : null
    const llevar = typeof route.query.llevar === 'string' ? route.query.llevar : null
    const barra = typeof route.query.barra === 'string' ? route.query.barra : null
    const next: View = mesa || llevar || barra ? (route.query.vista === 'carta' ? 'menu' : 'detail') : 'map'
    positions[next] = historyPos()
    if (next === 'map') {
      for (const k of ['detail', 'menu'] as View[]) delete positions[k]
      if (view.value !== 'map' || target.value) {
        view.value = 'map'
        target.value = null
        replaceName.value = null
        void mesera.loadTables().catch(() => {})
      }
      return
    }
    if (mesa && target.value?.tableId !== mesa) {
      const t = mesera.floorTables.value.find((x) => x.id === mesa)
      if (!t) return // las mesas aún no llegan: se reintenta al cargarlas
      setTableTarget(t)
    } else if (barra && target.value?.orderId !== barra) {
      const tab = mesera.tabs.value.find((x) => x.order.id === barra)
      const queued = outboxCommands.value.find((c) => c.orderId === barra)
      target.value = { tableId: null, orderId: barra, exists: !!tab, channel: 'barra', label: tab?.tabName ?? queued?.label ?? 'Barra' }
      seat.value = ''
    } else if (llevar && target.value?.orderId !== llevar) {
      const known = mesera.takeaways.value.some((x) => x.id === llevar)
      target.value = { tableId: null, orderId: llevar, exists: known, channel: 'llevar', label: 'Para llevar' }
      seat.value = ''
    }
    view.value = next
  }
  watch(() => route.query, applyQuery)
  watch(() => mesera.floorTables.value.length, () => applyQuery(), { immediate: true })

  function selectTable(clicked: TableView) {
    setTableTarget(clicked)
    navigate(isNew.value ? 'menu' : 'detail')
  }
  function selectTakeaway(o: OpenOrderSummary) {
    target.value = { tableId: null, orderId: o.id, exists: true, channel: 'llevar', label: 'Para llevar' }
    seat.value = ''
    navigate('detail')
  }
  function selectTab(t: BarTab) {
    target.value = { tableId: null, orderId: t.order.id, exists: true, channel: 'barra', label: t.tabName }
    seat.value = ''
    navigate('detail')
  }
  /** Cuenta nueva en barra a nombre del cliente: se abre al enviar el primer pedido */
  function newTab(name: string) {
    target.value = { tableId: null, orderId: uuidv7(), exists: false, channel: 'barra', label: name.trim() }
    seat.value = ''
    navigate('menu')
  }
  function newTakeaway() {
    target.value = { tableId: null, orderId: uuidv7(), exists: false, channel: 'llevar', label: 'Para llevar' }
    seat.value = ''
    navigate('menu')
  }
  function openOverdue(o: { orderId: string; tableId: string | null }) {
    const t = o.tableId ? mesera.floorTables.value.find((x) => x.id === o.tableId) : null
    if (t) return selectTable(t)
    const tab = mesera.tabs.value.find((x) => x.order.id === o.orderId)
    if (tab) return selectTab(tab)
    const k = mesera.takeaways.value.find((x) => x.id === o.orderId)
    if (k) selectTakeaway(k)
  }
  function backToMap() {
    replaceName.value = null
    navigate('map')
    target.value = null
    void mesera.loadTables().catch(() => {})
  }
  /** Desde la carta: a la mesa si ya tiene algo; si es nueva, al mapa */
  function backFromMenu() {
    if (isNew.value) backToMap()
    else navigate('detail')
  }

  return {
    view, target, maxSeats, seat, replaceName, isNew,
    navigate, setTableTarget, selectTable, selectTakeaway, selectTab, newTab, newTakeaway, openOverdue, backToMap, backFromMenu
  }
}

export type MeseraNavigation = ReturnType<typeof useMeseraNavigation>
