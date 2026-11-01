import type { MaybeRefOrGetter } from 'vue'

/**
 * Un solo reloj para toda la app: un setInterval alineado al segundo, compartido por todos los
 * cronómetros. Cada <UiElapsed> solo recalcula su texto; no hay un timer por ticket.
 *
 * El reloj se corrige con la hora del servidor (`syncServerTime(serverTime)`): la TV de cocina
 * puede tener la hora mal y el cronómetro debe coincidir con el `urgency` del servidor.
 */

const now = ref(Date.now())
const offsetMs = ref(0)
let subscribers = 0
let timer: ReturnType<typeof setTimeout> | null = null

function tick() {
  now.value = Date.now() + offsetMs.value
  // Re-alinea al inicio del siguiente segundo para que todos los cronómetros cambien a la vez
  timer = setTimeout(tick, 1000 - (Date.now() % 1000))
}

function subscribe() {
  if (import.meta.server) return
  subscribers++
  if (!timer) tick()
}

function unsubscribe() {
  subscribers = Math.max(0, subscribers - 1)
  if (subscribers === 0 && timer) {
    clearTimeout(timer)
    timer = null
  }
}

/** Ajusta el reloj a la hora del servidor (ISO de `serverTime` en /api/kitchen/tickets) */
export function syncServerTime(serverIso: string) {
  const server = Date.parse(serverIso)
  if (!Number.isNaN(server)) {
    offsetMs.value = server - Date.now()
    now.value = Date.now() + offsetMs.value
  }
}

/**
 * Milisegundos actuales (hora del servidor si se sincronizó), reactivos cada segundo.
 * SSR e hidratación usan la misma marca de tiempo (useState por request) para que el texto del
 * cronómetro no difiera entre servidor y cliente; el tic arranca al montar.
 */
export function useNow() {
  const ssrNow = useState('clock-now', () => Date.now())
  if (import.meta.server) return readonly(ssrNow)
  if (!timer && useNuxtApp().isHydrating) now.value = ssrNow.value
  if (getCurrentInstance()) {
    onMounted(subscribe)
    onBeforeUnmount(unsubscribe)
  }
  return readonly(now)
}

/** Hora de pared "12:47" en la zona del negocio */
export function useClock(timeZone: MaybeRefOrGetter<string> = 'America/Bogota') {
  const current = useNow()
  return computed(() => formatClock(new Date(current.value), toValue(timeZone)))
}

/**
 * Tiempo transcurrido desde `start` (ISO). Con umbrales devuelve además la urgencia
 * (misma regla que el servidor: atención desde warnMin, tarde desde lateMin).
 *
 *   const { label, urgency } = useElapsed(() => ticket.startedAt, () => thresholds)
 */
export function useElapsed(
  start: MaybeRefOrGetter<string | null | undefined>,
  thresholds?: MaybeRefOrGetter<{ warnMin: number; lateMin: number } | null | undefined>
) {
  const current = useNow()
  const seconds = computed(() => {
    const s = toValue(start)
    if (!s) return 0
    return Math.max(0, Math.floor((current.value - Date.parse(s)) / 1000))
  })
  const label = computed(() => formatElapsed(seconds.value))
  const minutes = computed(() => Math.floor(seconds.value / 60))
  const urgency = computed<UrgencyLevel>(() => {
    const t = toValue(thresholds)
    return t ? urgencyFor(seconds.value, t) : 'ok'
  })
  return { seconds, minutes, label, urgency }
}
