/**
 * Estado compartido de la app de mesera: mesas, cuentas en barra, carta, para llevar y "sin recoger", todo vivo por
 * un solo stream (`waiter` + `menu`). Se crea una vez en la página y se comparte con
 * `provideMesera()` / `useMeseraContext()` (mismo patrón que caja), sin pasarlo por props.
 * Mesas y carta se guardan en localStorage: si el servidor no responde, la app sigue con lo último.
 */
import type { InjectionKey } from 'vue'
import type { DomainEvent } from '~~/shared/types'
import type { MenuProduct, MenuResponse, OpenOrderSummary, PendingPickupsResponse, TableView, TablesResponse } from '~~/shared/types/api'

const CACHE_TABLES = 'mesera:tables'
const CACHE_MENU = 'mesera:menu'

function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}
function writeCache(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // localStorage no disponible (ventana privada o datos bloqueados): se sigue sin caché
  }
}

export function useMesera(onReadyExtra?: () => void) {
  const { api } = useApi()
  const toast = useToast()

  const tables = ref<TablesResponse | null>(null)
  const menu = ref<MenuResponse | null>(null)
  const takeaways = ref<OpenOrderSummary[]>([])
  const pendingPickups = ref<PendingPickupsResponse | null>(null)
  const loading = ref(true)
  const loadFailed = ref(false)
  const fromCache = ref(false)
  /** Se incrementa con cada evento de una orden: las vistas de detalle recargan si es la suya */
  const lastOrderEvent = ref<{ orderId: string | null; type: string; n: number }>({ orderId: null, type: '', n: 0 })

  async function fetchTables() {
    const r = await api('/api/tables', { toast: false })
    return r
  }
  async function fetchMenu() {
    const r = await api('/api/menu', { toast: false })
    return r
  }
  async function fetchOrders() {
    const r = await api('/api/orders', { toast: false })
    return r
  }
  async function fetchPending() {
    const r = await api('/api/pickups/pending', { toast: false })
    return r
  }

  async function loadTables() {
    const [t, o] = await Promise.all([fetchTables(), fetchOrders()])
    tables.value = t
    takeaways.value = o.filter((x) => x.channel === 'llevar')
    writeCache(CACHE_TABLES, t)
  }
  async function loadMenu() {
    const m = await fetchMenu()
    menu.value = m
    writeCache(CACHE_MENU, m)
  }
  async function loadPending() {
    const p = await fetchPending()
    pendingPickups.value = p
  }

  // El `ready` del stream y el montaje piden lo mismo casi a la vez: una sola carga en vuelo
  let inflight: Promise<void> | null = null
  function refreshAll() {
    inflight ??= doRefresh().finally(() => (inflight = null))
    return inflight
  }
  async function doRefresh() {
    try {
      await Promise.all([loadTables(), loadMenu(), loadPending()])
      loadFailed.value = false
      fromCache.value = false
    } catch {
      loadFailed.value = true
      if (!tables.value) {
        tables.value = readCache<TablesResponse>(CACHE_TABLES)
        menu.value = readCache<MenuResponse>(CACHE_MENU)
        fromCache.value = !!tables.value
      }
    } finally {
      loading.value = false
    }
  }

  const debounce = new Map<string, ReturnType<typeof setTimeout>>()
  onScopeDispose(() => debounce.forEach(clearTimeout))
  function later(key: string, fn: () => Promise<void>, ms = 250) {
    clearTimeout(debounce.get(key))
    debounce.set(key, setTimeout(() => void fn().catch(() => {}), ms))
  }

  type AvailabilityPatch = Pick<MenuProduct, 'id'> & Partial<Pick<MenuProduct, 'available' | 'unavailableReason' | 'portionsLeft'>>
  function applyAvailability(products: AvailabilityPatch[]) {
    if (!menu.value) return
    const byId = new Map(products.map((p) => [p.id, p]))
    menu.value = {
      ...menu.value,
      categories: menu.value.categories.map((c) => ({
        ...c,
        products: c.products.map((p) => {
          const patch = byId.get(p.id)
          return patch ? { ...p, ...patch } : p
        })
      }))
    }
  }

  function onEvent(e: DomainEvent) {
    if (e.type === 'product.availability_changed') {
      applyAvailability((e.payload.products as AvailabilityPatch[] | undefined) ?? [])
      return
    }
    if (e.type === 'menu.updated') return later('menu', loadMenu, 500)
    if (e.type === 'demo.reset') return
    if (e.type === 'order.qr_ordered') {
      // El cliente pidió solo: la mesera se entera aunque no mire el mapa (el pedido ya salió a la estación)
      const p = e.payload as { tableLabel?: string; opened?: boolean }
      toast.info(`Mesa ${p.tableLabel ?? ''} pidió desde el QR`.replace('  ', ' '), {
        description: p.opened ? 'Abrió la mesa y el pedido ya salió a barra o cocina.' : 'Ya salió a barra o cocina.'
      })
      try {
        navigator.vibrate?.(200)
      } catch {
        // Sin vibración (escritorio o permiso denegado): el aviso visual ya salió
      }
    }
    if (/^(order|table|item|tables|payment)\./.test(e.type)) {
      lastOrderEvent.value = { orderId: e.orderId, type: e.type, n: lastOrderEvent.value.n + 1 }
      later('tables', loadTables)
      later('pending', loadPending)
    }
  }

  const stream = useStream(['waiter', 'menu'], {
    persistKey: 'mesera',
    onReady: () => {
      void refreshAll()
      onReadyExtra?.()
    },
    onEvent
  })

  stream.on('pickup.overdue', () => {
    void loadPending()
    // Una sola vibración corta al cruzar el umbral (LAYOUT.md §Recordatorio)
    try {
      navigator.vibrate?.(200)
    } catch {
      // Sin vibración: el aviso visual ya salió
    }
  })

  // Respaldo por si el stream tarda: la primera carga no espera al `ready`
  onMounted(() => {
    void refreshAll()
    // Un minuto: los minutos "sin recoger" se recalculan solos con useNow; esto reajusta lo que el servidor sabe
    const t = setInterval(() => void loadPending().catch(() => {}), 60_000)
    onBeforeUnmount(() => clearInterval(t))
  })

  const now = useNow()
  /** Mesas con platos sin recoger pasado el umbral, de la más atrasada a la menos */
  const overdue = computed(() =>
    (pendingPickups.value?.orders ?? [])
      .map((o) => {
        const oldest = Math.min(...o.items.map((i) => new Date(i.sentAt).getTime()))
        const minutes = Number.isFinite(oldest) ? Math.max(o.minutesWaiting, Math.floor((now.value - oldest) / 60000)) : o.minutesWaiting
        return { ...o, minutes, label: accountLabel(o.channel, o.channel === 'barra' ? o.tabName : o.tableLabel, o.orderNumber) }
      })
      .sort((a, b) => b.minutes - a.minutes)
  )

  const floorTables = computed<TableView[]>(() => tables.value?.tables ?? [])
  /** Cuentas en barra abiertas (vienen en GET /api/tables) */
  const tabs = computed(() => tables.value?.tabs ?? [])

  const productById = computed(() => {
    const m = new Map<string, MenuProduct>()
    for (const c of menu.value?.categories ?? []) for (const p of c.products) m.set(p.id, p)
    return m
  })

  return {
    api, toast, stream, tables, floorTables, tabs, menu, takeaways, pendingPickups, overdue, loading, loadFailed, fromCache,
    lastOrderEvent, productById, refreshAll, loadTables, loadMenu, loadPending
  }
}

export type MeseraState = ReturnType<typeof useMesera>

const MESERA_KEY: InjectionKey<MeseraState> = Symbol('mesera')
export function provideMesera(state: MeseraState) {
  provide(MESERA_KEY, state)
}
export function useMeseraContext(): MeseraState {
  const state = inject(MESERA_KEY, null)
  if (!state) throw new Error('useMeseraContext() fuera de la página de mesera')
  return state
}
