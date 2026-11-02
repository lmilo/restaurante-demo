<script setup lang="ts">
/**
 * Tiempo "enviado → recogido" por plato, con los umbrales de atención y tarde de los ajustes
 * marcados como líneas finas. El color de la barra sube de talavera a ámbar a rojo, y además
 * cada fila dice "Atención" o "Tarde" con icono (el estado nunca va solo en color).
 */
import type { DashboardToday } from '~~/shared/types/api'

const props = defineProps<{ kitchen: DashboardToday['kitchen']; stations: Record<string, string> }>()

const t = computed(() => props.kitchen.thresholds)
const items = computed(() => props.kitchen.sentToPickupMinutes.byProduct)
const scale = computed(() => Math.max(t.value.lateMin * 1.4, ...items.value.map((i) => i.averageMinutes)))
const pos = (min: number) => `${Math.min(100, (min / scale.value) * 100)}%`
const fmt = (n: number) => n.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
function state(min: number): 'ok' | 'warn' | 'late' {
  return min >= t.value.lateMin ? 'late' : min >= t.value.warnMin ? 'warn' : 'ok'
}
const barColor = { ok: 'var(--brand-2)', warn: 'var(--warning)', late: 'var(--danger)' }
const avg = computed(() => props.kitchen.sentToPickupMinutes.average)
</script>

<template>
  <div>
    <div class="mb-3 flex flex-wrap items-baseline gap-x-6 gap-y-1">
      <p class="text-sm text-ink-muted">Promedio general</p>
      <p class="tabular text-2xl font-extrabold">{{ avg == null ? '—' : `${fmt(avg)} min` }}</p>
      <p class="text-sm text-ink-muted">{{ kitchen.sentToPickupMinutes.items }} productos recogidos hoy</p>
    </div>

    <UiEmptyState v-if="!items.length" icon="timer" title="Hoy todavía no se ha recogido nada." description="Los tiempos aparecen cuando las meseras recogen en el pase." />
    <template v-else>
      <div class="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_10rem] gap-x-4 text-xs font-semibold text-ink-muted" aria-hidden="true">
        <span />
        <div class="relative h-9">
          <span class="absolute -translate-x-1/2 whitespace-nowrap" :style="{ left: pos(t.warnMin) }">Atención {{ t.warnMin }} min</span>
          <span class="absolute top-4 -translate-x-1/2 whitespace-nowrap" :style="{ left: pos(t.lateMin) }">Tarde {{ t.lateMin }} min</span>
        </div>
        <span />
      </div>
      <ul class="max-h-[340px] overflow-y-auto" tabindex="0" aria-label="Tiempo de preparación por producto">
        <li v-for="p in items" :key="p.productId" class="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_10rem] items-center gap-x-4 border-b border-line py-2 last:border-0">
          <div class="min-w-0">
            <p class="truncate text-[15px] font-semibold" :title="p.name">{{ p.name }}</p>
            <p class="text-sm text-ink-muted">{{ p.items }} {{ p.items === 1 ? 'producto' : 'productos' }}</p>
          </div>
          <div class="relative h-6" aria-hidden="true">
            <span class="absolute inset-y-0 w-px bg-line-strong" :style="{ left: pos(t.warnMin) }" />
            <span class="absolute inset-y-0 w-px bg-line-strong" :style="{ left: pos(t.lateMin) }" />
            <div class="absolute left-0 top-1.5 h-3 rounded-r-xs" :style="{ width: pos(p.averageMinutes), background: barColor[state(p.averageMinutes)] }" />
          </div>
          <div class="flex items-center justify-end gap-2">
            <UiStatusBadge v-if="state(p.averageMinutes) !== 'ok'" :status="state(p.averageMinutes)" :label="state(p.averageMinutes) === 'late' ? 'Tarde' : 'Atención'" size="sm" />
            <p class="tabular whitespace-nowrap text-[15px] font-bold">{{ fmt(p.averageMinutes) }} min</p>
          </div>
        </li>
      </ul>
    </template>

    <div class="mt-5 border-t border-line pt-4">
      <h3 class="flex items-center gap-2 text-[15px] font-extrabold">
        <Icon name="lucide:triangle-alert" class="size-4" aria-hidden="true" />
        Órdenes sobre el umbral
        <span class="tabular rounded-pill bg-surface-2 px-2 text-sm">{{ kitchen.lateCount }}</span>
      </h3>
      <p v-if="!kitchen.lateTickets.length" class="mt-2 text-sm text-ink-muted">Ningún ticket pasó de {{ t.lateMin }} min hoy.</p>
      <ul v-else class="mt-2 max-h-48 overflow-y-auto" tabindex="0" aria-label="Órdenes sobre el umbral">
        <li v-for="l in kitchen.lateTickets" :key="l.batchId" class="flex items-center justify-between gap-3 border-b border-line py-2 text-[15px] last:border-0">
          <span class="min-w-0 truncate"><strong class="tabular">Orden #{{ l.orderNumber }}</strong> <span class="text-ink-muted">· {{ stations[l.stationId] ?? 'Estación' }}</span></span>
          <span class="flex shrink-0 items-center gap-2">
            <UiStatusBadge :status="l.pickedUp ? 'late' : 'danger'" :label="l.pickedUp ? 'Recogido tarde' : 'Sin recoger'" size="sm" />
            <strong class="tabular whitespace-nowrap">{{ fmt(l.sentToPickupMinutes) }} min</strong>
          </span>
        </li>
      </ul>
    </div>
  </div>
</template>
