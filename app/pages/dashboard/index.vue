<script setup lang="ts">
import { COMP_REASON_LABEL, type CompReason } from '~~/shared/types'
import { useDashboard } from '~/composables/dashboard/useDashboard'

definePageMeta({ layout: false, roles: PAGE_ROLES.dashboard, title: 'Hoy' })

const { money, number } = useMoney()
const { range, today, compare, hourly, loading, refreshing, failed, updatedAt, refresh, stream } = useDashboard()
const now = useNow()
const { api } = useApi()

// El panel «En vivo» no abre otro stream: se refresca con los eventos del del dashboard
const liveRef = ref<{ refreshSoon: () => void } | null>(null)
stream.on('*', () => liveRef.value?.refreshSoon())

const METHOD_LABEL: Record<string, string> = {
  efectivo: 'Efectivo', datafono: 'Datáfono', nequi: 'Nequi', daviplata: 'Daviplata', breb: 'Bre-B', transferencia: 'Transferencia'
}
const CHANNEL_LABEL: Record<string, string> = { mesa: 'En mesa', barra: 'Cuentas en barra', llevar: 'Para llevar', qr: 'Pedido por QR' }
const compsSub = computed(() => {
  const c = today.value?.comps
  if (!c) return undefined
  if (!hasMoney.value) return c.count ? `${c.count} ${c.count === 1 ? 'producto' : 'productos'} en ${c.orders} ${c.orders === 1 ? 'cuenta' : 'cuentas'}` : 'Ninguna todavía'
  if (!c.count) return 'Ninguna todavía · a precio de carta'
  const top = c.byReason[0]
  return `${c.count} ${c.count === 1 ? 'producto' : 'productos'} en ${c.orders} ${c.orders === 1 ? 'cuenta' : 'cuentas'} · a precio de carta${top ? ` · más: ${COMP_REASON_LABEL[top.reason as CompReason] ?? top.reason}` : ''}`
})

const stations = ref<Record<string, string>>({})
async function loadStations() {
  try {
    const list = await api('/api/kitchen/stations', { query: { include: 'inactive' }, toast: false })
    stations.value = Object.fromEntries(list.map((s: { id: string; name: string }) => [s.id, s.name]))
  } catch {
    stations.value = {}
  }
}
onMounted(loadStations)

const ranges = [{ value: '7', label: '7 días' }, { value: '30', label: '30 días' }]
const rangeLabel = computed(() => `promedio de ${range.value} días`)

const dateLabel = computed(() => {
  if (!today.value) return 'Hoy'
  const d = new Date(`${today.value.date}T12:00:00`)
  const s = d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })
  return `Hoy · ${s}`
})
const ago = computed(() => {
  if (!updatedAt.value) return ''
  const s = Math.max(0, Math.round((now.value - updatedAt.value) / 1000))
  return s < 5 ? 'ahora mismo' : s < 60 ? `hace ${s} s` : `hace ${Math.round(s / 60)} min`
})
const nowHour = computed(() => (today.value ? Number(new Date(now.value).toLocaleString('es-CO', { hour: 'numeric', hour12: false, timeZone: today.value.timezone })) : undefined))

// Sin caja el servidor no manda claves monetarias: solo se pintan las tarjetas operativas
const hasMoney = computed(() => !today.value || 'sales' in today.value)
const hourRows = computed(() => {
  if (!today.value?.byHour || !hourly.value) return []
  return today.value.byHour
    .filter((h) => h.sales > 0 || (hourly.value!.byHour[h.hour]?.sales ?? 0) > 0)
    .map((h) => [`${String(h.hour).padStart(2, '0')}:00`, money(h.sales), money(hourly.value!.byHour[h.hour]?.sales ?? 0)])
})
const topItems = computed(() =>
  (today.value?.topProducts ?? []).map((p) => ({ key: p.productId, label: p.name, value: p.qty, display: `${p.qty} uds.`, sub: p.sales === undefined ? '' : money(p.sales) }))
)
const methodItems = computed(() =>
  (today.value?.byMethod ?? [])
    .filter((m) => m.amount > 0 || m.count > 0)
    .sort((a, b) => b.amount - a.amount)
    .map((m) => ({ key: m.method, label: METHOD_LABEL[m.method] ?? m.method, value: m.amount, display: money(m.amount), sub: `${m.count} ${m.count === 1 ? 'pago' : 'pagos'} · propina ${money(m.tips)}` }))
)
const channelItems = computed(() =>
  (today.value?.byChannel ?? [])
    .filter((c) => c.channel !== 'qr' || c.orders > 0)
    .map((c) => ({ key: c.channel, label: CHANNEL_LABEL[c.channel] ?? c.channel, value: c.sales, display: money(c.sales), sub: `${c.orders} ${c.orders === 1 ? 'orden' : 'órdenes'}` }))
)
const noSalesYet = computed(() => !loading.value && today.value && today.value.orders === 0)
</script>

<template>
  <NuxtLayout name="staff" title="Hoy" wide>
    <div class="mx-auto flex max-w-[1440px] flex-col gap-6 md:px-2">
      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 class="text-2xl font-extrabold">{{ dateLabel }}</h2>
        <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div class="flex items-center gap-2">
            <span class="text-sm font-semibold text-ink-muted" id="cmp-label">Comparar con</span>
            <UiTabs v-model="range" variant="segmented" label="Ventana de comparación" :items="ranges" />
          </div>
          <p class="flex items-center gap-2 text-sm text-ink-muted" aria-live="polite">
            <span :class="['size-2.5 rounded-pill', stream.isOnline.value ? 'bg-success motion-safe:animate-pulse' : 'bg-warning']" aria-hidden="true" />
            <span class="font-bold text-ink">{{ stream.isOnline.value ? 'En vivo' : 'Sin conexión' }}</span>
            <span v-if="ago">· actualizado {{ ago }}</span>
          </p>
        </div>
      </div>

      <UiBanner v-if="failed" tone="warning" icon="wifi-off" title="No pudimos actualizar las cifras." description="Mostramos las últimas que llegaron. Reintenta en unos segundos." @click="refresh" />

      <section aria-label="Cifras de hoy" class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <DashboardKpi v-if="hasMoney" label="Ventas" icon="banknote" :loading="loading" :value="money(today?.sales)" :pct="compare?.deltaPct.salesVsAvgUntilNow" :against="`${rangeLabel} a esta hora`" />
        <DashboardKpi label="Órdenes" icon="receipt" :loading="loading" :value="number(today?.orders ?? 0)" :sub="today ? `${today.live.openOrders} abiertas ahora · ${today.live.occupiedTables} mesas ocupadas` : undefined" />
        <DashboardKpi v-if="hasMoney" label="Ticket promedio" icon="calculator" :loading="loading" :value="money(today?.avgTicket)" :pct="compare?.deltaPct.avgTicket" :against="rangeLabel" />
        <DashboardKpi v-if="hasMoney" label="Propinas (total)" icon="hand-coins" :loading="loading" :value="money(today?.tipsTotal)" :sub="compare ? `Promedio diario de ${range} días: ${money(compare.average.tips)}` : undefined" />
        <DashboardKpi label="Cortesías de hoy" icon="gift" :loading="loading" :value="hasMoney ? money(today?.comps.value ?? 0) : number(today?.comps.count ?? 0)" :sub="compsSub" data-demo="kpi-comps" />
      </section>

      <UiBanner v-if="noSalesYet" tone="info" icon="chart-no-axes-column" :title="hasMoney ? 'Hoy todavía no hay ventas.' : 'Hoy todavía no hay órdenes cerradas.'" :description="hasMoney ? 'Las cifras aparecen cuando caja cierre la primera orden.' : 'Las cifras aparecen cuando cierres la primera mesa.'" compact />

      <DashboardLive ref="liveRef" :today="today" />

      <div class="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div v-if="hasMoney" class="flex flex-col gap-6 xl:col-span-8">
          <DashboardChartCard title="Ventas por hora" :subtitle="`Hoy contra el ${rangeLabel}, por hora de cierre`" :head="['Hora', 'Hoy', `Promedio ${range} días`]" :rows="hourRows" :busy="refreshing">
            <UiSkeleton v-if="loading || !today || !hourly" class="block h-[300px] w-full" />
            <DashboardHourlyChart v-else :today="today.byHour ?? []" :average="hourly.byHour" :days="range" :now-hour="nowHour" />
          </DashboardChartCard>
          <DashboardChartCard title="Por canal" subtitle="Ventas por origen del pedido" :head="['Canal', 'Ventas', 'Órdenes']" :rows="(today?.byChannel ?? []).map((c) => [CHANNEL_LABEL[c.channel] ?? c.channel, money(c.sales), c.orders])" :busy="refreshing">
            <UiSkeleton v-if="loading" :lines="2" />
            <DashboardBarList v-else :items="channelItems" empty-title="Sin ventas todavía." />
          </DashboardChartCard>
        </div>
        <div :class="hasMoney ? 'xl:col-span-4' : 'xl:col-span-6'">
          <DashboardChartCard title="Más vendidos" subtitle="Por unidades, hoy" :head="hasMoney ? ['Producto', 'Uds.', 'Ventas'] : ['Producto', 'Uds.']" :rows="topItems.map((i) => (hasMoney ? [i.label, i.value, i.sub] : [i.label, i.value]))" :busy="refreshing">
            <UiSkeleton v-if="loading" :lines="6" />
            <DashboardBarList v-else stacked :items="topItems" empty-title="Sin ventas todavía." empty-text="Aquí verás lo que más sale." />
          </DashboardChartCard>
        </div>
        <div v-if="hasMoney" class="xl:col-span-6">
          <DashboardChartCard title="Por medio de pago" subtitle="Monto cobrado hoy" :head="['Medio', 'Monto', 'Pagos', 'Propina']" :rows="(today?.byMethod ?? []).map((m) => [METHOD_LABEL[m.method] ?? m.method, money(m.amount), m.count, money(m.tips)])" :busy="refreshing">
            <UiSkeleton v-if="loading" :lines="4" />
            <DashboardBarList v-else :items="methodItems" empty-title="Sin cobros todavía." empty-text="Los pagos aparecen cuando caja cobra." />
          </DashboardChartCard>
        </div>
        <div class="xl:col-span-6">
          <DashboardChartCard title="Tiempos de barra y cocina" subtitle="Enviado hasta recogido en el pase" :head="['Producto', 'Uds.', 'Promedio (min)']" :rows="(today?.kitchen.sentToPickupMinutes.byProduct ?? []).map((p) => [p.name, p.items, p.averageMinutes.toLocaleString('es-CO', { minimumFractionDigits: 1 })])" :busy="refreshing">
            <UiSkeleton v-if="loading || !today" :lines="6" />
            <DashboardKitchenTimes v-else :kitchen="today.kitchen" :stations="stations" />
          </DashboardChartCard>
        </div>
      </div>
    </div>
  </NuxtLayout>
</template>
