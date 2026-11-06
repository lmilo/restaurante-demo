<script setup lang="ts">
/** Resumen: uso de las últimas 8 semanas (solo agregados) y los últimos movimientos del bar */
import type { PlatformTenantDetail, PlatformUsage } from '~~/shared/types/api'

const props = defineProps<{ detail: PlatformTenantDetail }>()
const { api } = usePlatformApi()
const now = usePlatformNow()
const { data, status, error, refresh } = await useAsyncData(
  () => `pf-usage-${props.detail.slug}`,
  () => api<PlatformUsage>(`/api/platform/tenants/${props.detail.slug}/usage`, { query: { weeks: 8 } })
)

const weeks = computed(() => data.value?.weeks ?? [])
const current = computed(() => weeks.value.at(-1))
const maxOrders = computed(() => Math.max(1, ...weeks.value.map((w) => w.orders)))

// Barras: una por semana, alto proporcional a las órdenes (el valor exacto va en la tabla de abajo)
const W = 320
const H = 96
const barW = computed(() => (weeks.value.length ? W / weeks.value.length : W))
const bar = (orders: number, i: number) => {
  const h = Math.max(orders > 0 ? 3 : 0, Math.round((orders / maxOrders.value) * (H - 20)))
  return { x: i * barW.value + barW.value * 0.2, y: H - 14 - h, w: barW.value * 0.6, h }
}

const ACTIONS: Record<string, string> = {
  'tenant.created': 'Alta del bar',
  'tenant.status_changed': 'Cambio de estado',
  'tenant.activation_regenerated': 'Enlace de activación nuevo',
  'tenant.modules_changed': 'Cambio de módulos',
  'account.updated': 'Plan y cobro editado',
  'charge.updated': 'Cobro registrado',
  'charges.generated': 'Cobros generados',
  'support.enroll_code': 'Código de equipo',
  'support.device_revoked': 'Equipo revocado',
  'support.pin_reset': 'PIN restablecido',
  'support.user_unlocked': 'Usuario desbloqueado'
}
const dayLabel = (iso: string) => fechaCorta(iso.slice(0, 10))
</script>

<template>
  <div>
    <div>
      <div v-if="status === 'pending' && !data" role="status" aria-busy="true"><span class="sr-only">Cargando el uso…</span>
        <div v-for="i in 3" :key="i" class="pf-skel" />
      </div>
      <div v-else-if="error" class="pf-notice pf-notice--bad" role="alert">
        <div class="pf-stack" style="gap: 0.5rem">
          <span>{{ platformErrorText(error) }}</span>
          <button type="button" class="pf-btn pf-btn--secondary pf-btn--sm" style="align-self: start" @click="refresh()">Reintentar</button>
        </div>
      </div>
      <template v-else-if="current">
        <h2 class="pf-h2" style="margin-bottom: 0.75rem">Esta semana</h2>
        <div class="pf-kpis">
          <div class="pf-kpi"><span class="or-label pf-muted">Órdenes</span><div class="pf-kpi__v">{{ current.orders }}</div></div>
          <div class="pf-kpi"><span class="or-label pf-muted">Ítems</span><div class="pf-kpi__v">{{ current.items }}</div></div>
          <div class="pf-kpi"><span class="or-label pf-muted">Ventas</span><div class="pf-kpi__v">{{ pesos(current.sales) }}</div></div>
          <div class="pf-kpi"><span class="or-label pf-muted">Personal activo</span><div class="pf-kpi__v">{{ current.activeStaff }}</div></div>
          <div class="pf-kpi"><span class="or-label pf-muted">Equipos vistos</span><div class="pf-kpi__v">{{ current.devicesSeen }}</div></div>
        </div>

        <section class="pf-card" aria-labelledby="pf-uso">
          <div class="pf-card__head"><h2 id="pf-uso" class="pf-h2">Uso de 8 semanas</h2><span class="pf-hint">Último uso: {{ haceCuanto(detail.lastActivity, now) }}</span></div>
          <svg class="pf-bars" :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="`Órdenes por semana: ${weeks.map((w) => w.orders).join(', ')}`" style="width: 100%; max-width: 520px; height: auto">
            <g v-for="(w, i) in weeks" :key="w.weekStart">
              <rect :x="bar(w.orders, i).x" :y="bar(w.orders, i).y" :width="bar(w.orders, i).w" :height="bar(w.orders, i).h" rx="2" />
              <text :x="i * barW + barW / 2" :y="H - 2" text-anchor="middle">{{ w.weekStart.slice(5).replace('-', '/') }}</text>
            </g>
          </svg>
          <div class="pf-tablewrap" style="margin-top: 1rem">
            <table class="pf-table">
              <caption>Uso semanal</caption>
              <thead>
                <tr>
                  <th scope="col">Semana del</th>
                  <th scope="col" class="is-num">Órdenes</th>
                  <th scope="col" class="is-num">Ítems</th>
                  <th scope="col" class="is-num">Ventas</th>
                  <th scope="col" class="is-num">Personal</th>
                  <th scope="col" class="is-num">Equipos</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="w in [...weeks].reverse()" :key="w.weekStart">
                  <td class="is-nowrap">{{ fechaCorta(w.weekStart) }}</td>
                  <td class="is-num">{{ w.orders }}</td>
                  <td class="is-num">{{ w.items }}</td>
                  <td class="is-num">{{ pesos(w.sales) }}</td>
                  <td class="is-num">{{ w.activeStaff }}</td>
                  <td class="is-num">{{ w.devicesSeen }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="pf-hint" style="margin-top: 0.5rem">Equipos vistos es aproximado: solo se guarda la última vez que se vio cada equipo, así que las semanas viejas quedan cortas.</p>
        </section>
      </template>
    </div>

    <section class="pf-card" aria-labelledby="pf-mov">
      <div class="pf-card__head"><h2 id="pf-mov" class="pf-h2">Últimos movimientos</h2></div>
      <p v-if="!detail.audit.length" class="pf-muted">Todavía no hay movimientos de este bar.</p>
      <div v-else class="pf-tablewrap">
        <table class="pf-table">
          <caption>Últimos movimientos</caption>
          <thead><tr><th scope="col">Fecha</th><th scope="col">Qué pasó</th></tr></thead>
          <tbody>
            <tr v-for="a in detail.audit" :key="a.id">
              <td class="is-nowrap">{{ dayLabel(a.at) }}</td>
              <td>{{ ACTIONS[a.action] ?? a.action }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
