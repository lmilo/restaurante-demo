import type { DomainEvent, StreamChannel } from '~~/shared/types'

/**
 * Tiempo real por SSE (docs/API.md §1) con reconexión y sin pérdidas.
 *
 *   const stream = useStream(['waiter', 'menu'], {
 *     onReady: () => refresh(),                       // carga el estado DESPUÉS de ready
 *     onEvent: (e) => { if (e.type === 'order.sent') refresh() }
 *   })
 *   stream.on('product.availability_changed', (e) => …)
 *   stream.status.value // 'connecting' | 'online' | 'reconnecting' | 'offline'
 *
 * - Reconexión exponencial (1 s → 30 s, con jitter). Al reconectar pide `?after=<último seq>` y el
 *   servidor reenvía lo perdido; los eventos repetidos se descartan por seq.
 * - Si pasan 45 s sin evento ni ping, reconecta (conexiones "zombi" del Wi-Fi).
 * - `persistKey` guarda el último seq en sessionStorage: al recargar la página no se pierde nada.
 * - `demo.reset` recarga la app (o llama `onReset`); dentro de un marco de /demo lo recarga /demo. `settings.updated` refresca la marca y `me` (aviso de cuenta).
 * - Solo corre en el cliente; se abre en onMounted y se cierra al desmontar.
 */

export type StreamStatus = 'connecting' | 'online' | 'reconnecting' | 'offline'

export interface StreamOptions {
  /** Ruta del stream. Por defecto /api/stream; la carta usa /api/public/stream/<qrToken> */
  url?: string
  onEvent?: (event: DomainEvent) => void
  /** Llega una vez por conexión, al terminar el replay: momento de (re)cargar el estado */
  onReady?: (lastSeq: number) => void
  onReset?: () => void
  persistKey?: string
  /** Conectar al montar (por defecto true) */
  immediate?: boolean
}

const STALE_MS = 45_000
const MAX_BACKOFF_MS = 30_000
/** Tras este tiempo sin poder reconectar se muestra "Sin conexión" en vez de "Reconectando…" */
const OFFLINE_AFTER_MS = 10_000

export interface ConnectionState {
  active: boolean
  status: StreamStatus
  lastEventAt: number | null
  offlineSince: number | null
}

/**
 * Estado del stream activo de la página, para que el layout pinte el indicador sin conocer la
 * página: <UiOnlineIndicator v-bind="useConnection().value" />. `active` es false sin stream.
 */
export function useConnection() {
  return useState<ConnectionState>('stream-connection', () => ({ active: false, status: 'connecting', lastEventAt: null, offlineSince: null }))
}

export function useStream(channels: MaybeRefOrGetter<StreamChannel[]>, options: StreamOptions = {}) {
  const status = ref<StreamStatus>('connecting')
  const lastSeq = ref<number | null>(null)
  const lastEventAt = ref<number | null>(null)
  const offlineSince = ref<number | null>(null)
  const handlers = new Map<string, Set<(e: DomainEvent) => void>>()
  const tenantBrand = useTenantBrand()
  const connection = useConnection()
  const demoFrame = useDemoFrame()
  // Solo el stream del personal: la carta pública no tiene sesión que recargar
  const session = options.url ? null : useSession()

  let source: EventSource | null = null
  let attempt = 0
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let watchdog: ReturnType<typeof setInterval> | null = null
  let lastActivity = 0
  let closedByUser = false

  if (import.meta.client && options.persistKey) {
    try {
      const saved = Number(sessionStorage.getItem(`stream:${options.persistKey}`))
      if (saved > 0) lastSeq.value = saved
    } catch {
      // sessionStorage no disponible (ventana privada o datos bloqueados): se sigue sin recordar; el stream retoma desde el estado actual
    }
  }

  function saveSeq(seq: number) {
    lastSeq.value = seq
    if (!options.persistKey) return
    try {
      sessionStorage.setItem(`stream:${options.persistKey}`, String(seq))
    } catch {
      // sessionStorage no disponible (ventana privada o datos bloqueados): se sigue sin recordar
    }
  }

  function buildUrl() {
    const params = new URLSearchParams()
    const list = toValue(channels)
    if (list.length) params.set('channels', list.join(','))
    if (lastSeq.value !== null) params.set('after', String(lastSeq.value))
    // EventSource no manda cabeceras: el marco de /demo va en la query (app/plugins/demo-frame.ts)
    if (demoFrame.value) params.set('demoFrame', demoFrame.value)
    const qs = params.toString()
    return `${options.url ?? '/api/stream'}${qs ? `?${qs}` : ''}`
  }

  function dispatch(event: DomainEvent) {
    options.onEvent?.(event)
    handlers.get(event.type)?.forEach((h) => h(event))
    handlers.get('*')?.forEach((h) => h(event))
    if (event.type === 'settings.updated') {
      void tenantBrand.refresh()
      // El estado de la cuenta (pausada, con pago pendiente) viaja en `me`: sin esto el aviso no cambia hasta recargar
      if (session?.loggedIn.value) void session.loadMe().catch(() => {})
    }
    if (event.type === 'demo.reset') {
      try {
        if (options.persistKey) sessionStorage.removeItem(`stream:${options.persistKey}`)
      } catch {
        // sessionStorage no disponible (ventana privada o datos bloqueados): se sigue sin recordar
      }
      if (options.onReset) options.onReset()
      // En un marco de /demo el token viejo queda revocado: /demo recarga el marco con uno nuevo
      else if (!demoFrame.value) reloadNuxtApp({ force: true })
    }
  }

  function markActivity() {
    lastActivity = Date.now()
    lastEventAt.value = lastActivity
  }

  function connect() {
    if (import.meta.server) return
    closedByUser = false
    cleanupSource()
    if (status.value !== 'offline') status.value = attempt === 0 ? 'connecting' : 'reconnecting'
    const es = new EventSource(buildUrl(), { withCredentials: true })
    source = es
    lastActivity = Date.now()

    es.addEventListener('ready', (e) => {
      const data = JSON.parse((e as MessageEvent).data) as { lastSeq: number }
      if (lastSeq.value === null || data.lastSeq > lastSeq.value) saveSeq(data.lastSeq)
      attempt = 0
      status.value = 'online'
      offlineSince.value = null
      markActivity()
      options.onReady?.(lastSeq.value ?? data.lastSeq)
    })
    es.addEventListener('ping', markActivity)
    es.onmessage = (e) => {
      markActivity()
      const event = JSON.parse(e.data) as DomainEvent
      if (lastSeq.value !== null && event.seq <= lastSeq.value) return
      saveSeq(event.seq)
      dispatch(event)
    }
    es.onerror = () => {
      // Reconectamos a mano con ?after= para controlar el backoff y el estado visible
      cleanupSource()
      scheduleReconnect()
    }
  }

  function scheduleReconnect() {
    if (closedByUser) return
    if (offlineSince.value === null) offlineSince.value = Date.now()
    status.value = Date.now() - offlineSince.value > OFFLINE_AFTER_MS || !navigator.onLine ? 'offline' : 'reconnecting'
    const base = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt)
    attempt++
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = setTimeout(connect, base + Math.random() * base * 0.3)
  }

  function cleanupSource() {
    if (source) {
      source.onerror = null
      source.onmessage = null
      source.close()
      source = null
    }
  }

  function close() {
    closedByUser = true
    cleanupSource()
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = null
  }

  function on(type: string, handler: (e: DomainEvent) => void) {
    if (!handlers.has(type)) handlers.set(type, new Set())
    handlers.get(type)!.add(handler)
    return () => handlers.get(type)?.delete(handler)
  }

  function onOnline() {
    attempt = 0
    connect()
  }
  function onOffline() {
    if (offlineSince.value === null) offlineSince.value = Date.now()
    status.value = 'offline'
  }

  watch([status, lastEventAt, offlineSince], () => {
    connection.value = { active: true, status: status.value, lastEventAt: lastEventAt.value, offlineSince: offlineSince.value }
  })

  onMounted(() => {
    connection.value = { ...connection.value, active: true }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    watchdog = setInterval(() => {
      if (source && Date.now() - lastActivity > STALE_MS) {
        cleanupSource()
        scheduleReconnect()
      }
    }, 5000)
    if (options.immediate !== false) connect()
  })

  onBeforeUnmount(() => {
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
    if (watchdog) clearInterval(watchdog)
    close()
    connection.value = { active: false, status: 'connecting', lastEventAt: null, offlineSince: null }
  })

  // Cambiar de canales (p. ej. otra estación) reabre el stream conservando el seq
  watch(
    () => toValue(channels).join(','),
    (next, prev) => {
      if (next !== prev && source) connect()
    }
  )

  return {
    status: readonly(status),
    isOnline: computed(() => status.value === 'online'),
    lastSeq: readonly(lastSeq),
    lastEventAt: readonly(lastEventAt),
    offlineSince: readonly(offlineSince),
    on,
    connect,
    close
  }
}
