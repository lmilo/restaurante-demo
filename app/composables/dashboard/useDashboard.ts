import type { DashboardCompare, DashboardToday } from '~~/shared/types/api'

export interface HourlyAverage {
  days: number
  byHour: Array<{ hour: number; sales: number; orders: number }>
}

export type CompareDays = '7' | '30'

/**
 * Estado del dashboard del dueño: hoy en vivo + comparativo contra los últimos 7/30 días.
 * Un solo stream (canal dashboard); cada evento refresca con un pequeño debounce para no
 * disparar tres consultas por cada plato recogido.
 */
export function useDashboard() {
  const { api } = useApi()
  const range = ref<CompareDays>('7')
  const today = ref<DashboardToday | null>(null)
  const compare = ref<DashboardCompare | null>(null)
  const hourly = ref<HourlyAverage | null>(null)
  const loading = ref(true)
  const refreshing = ref(false)
  const failed = ref(false)
  const updatedAt = ref<number | null>(null)

  async function fetchToday() {
    const r = await api('/api/dashboard/today', { toast: false })
    return r
  }
  async function fetchCompare(days: CompareDays) {
    const r = await api('/api/dashboard/compare', { query: { days }, toast: false })
    return r
  }
  async function fetchHourly(days: CompareDays) {
    const r = await api('/api/dashboard/hourly', { query: { days }, toast: false })
    return r
  }

  async function refresh() {
    refreshing.value = true
    try {
      const t = await fetchToday()
      today.value = t
      // Sin caja no hay ventas que comparar: ni se piden (el servidor responde 404 module_disabled)
      if ('sales' in t) {
        const [c, h] = await Promise.all([fetchCompare(range.value), fetchHourly(range.value)])
        compare.value = c
        hourly.value = h as HourlyAverage
      } else {
        compare.value = null
        hourly.value = null
      }
      updatedAt.value = Date.now()
      failed.value = false
    } catch {
      failed.value = true
    } finally {
      loading.value = false
      refreshing.value = false
    }
  }

  let timer: ReturnType<typeof setTimeout> | null = null
  function refreshSoon() {
    if (timer) clearTimeout(timer)
    timer = setTimeout(refresh, 500)
  }
  onBeforeUnmount(() => timer && clearTimeout(timer))

  const stream = useStream(['dashboard'], {
    persistKey: 'dashboard',
    onReady: () => refresh(),
    onEvent: () => refreshSoon()
  })

  watch(range, () => refresh())

  return { range, today, compare, hourly, loading, refreshing, failed, updatedAt, refresh, stream }
}
