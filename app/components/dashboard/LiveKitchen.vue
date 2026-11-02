<script setup lang="ts">
/** Pestaña Barra y cocina: una tarjeta por estación con sus cifras y los tickets más viejos. */
import type { LiveStation } from '~/composables/dashboard/useLive'

defineProps<{
  stations: LiveStation[]
  loaded: boolean
  thresholds: { warnMin: number; lateMin: number }
  averageOf: (stationId: string) => number | null
  overall: number | null
}>()

const SHOWN = 5
const fmt = (n: number) => n.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
</script>

<template>
  <div>
    <div v-if="!loaded" class="grid gap-4 lg:grid-cols-2">
      <UiSkeleton class="block h-56 w-full" />
      <UiSkeleton class="block h-56 w-full" />
    </div>
    <UiEmptyState v-else-if="!stations.length" icon="chef-hat" title="Aún no hay estaciones." description="Créalas en Admin y aquí verás su trabajo." />
    <div v-else class="grid gap-4 lg:grid-cols-2">
      <section v-for="s in stations" :key="s.id" class="flex flex-col rounded-card border border-line bg-bg p-4" :aria-label="`Estación ${s.name}`">
        <header class="flex items-center justify-between gap-3">
          <h3 class="flex items-center gap-2 text-lg font-extrabold"><Icon :name="/barra|bar\b/i.test(s.name) ? 'lucide:martini' : 'lucide:chef-hat'" class="size-5 text-ink-muted" aria-hidden="true" />{{ s.name }}</h3>
          <UiButton size="sm" variant="secondary" icon="tv" :to="`/cocina/${s.slug}`">Ver TV</UiButton>
        </header>

        <dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          <div>
            <dt class="text-sm text-ink-muted">Abiertos</dt>
            <dd class="tabular text-2xl font-extrabold">{{ s.open }}</dd>
          </div>
          <div>
            <dt class="text-sm text-ink-muted">Más antiguo</dt>
            <dd class="tabular text-2xl font-extrabold">{{ s.oldestMin === null ? '—' : `${s.oldestMin} min` }}</dd>
          </div>
          <div>
            <dt class="text-sm text-ink-muted">Atrasados <span class="whitespace-nowrap">(&ge;{{ thresholds.lateMin }} min)</span></dt>
            <dd :class="['tabular flex items-center gap-1.5 text-2xl font-extrabold', s.late > 0 && 'text-danger-fg']">
              <Icon v-if="s.late > 0" name="lucide:octagon-alert" class="size-5" aria-hidden="true" />{{ s.late }}
            </dd>
          </div>
          <div>
            <dt class="text-sm text-ink-muted">Promedio hoy</dt>
            <dd class="tabular text-2xl font-extrabold">
              <template v-if="averageOf(s.id) !== null">{{ fmt(averageOf(s.id)!) }} min</template>
              <template v-else>—</template>
            </dd>
          </div>
        </dl>

        <ul v-if="s.rows.length" class="mt-4 divide-y divide-line border-t border-line">
          <li v-for="r in s.rows.slice(0, SHOWN)" :key="r.key" class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
            <span class="min-w-0 flex-1">
              <span class="block truncate font-bold">{{ r.where }}</span>
              <span class="block truncate text-sm text-ink-muted">{{ r.waiter ?? 'Sin mesera' }} · {{ r.plates }} {{ r.plates === 1 ? 'producto' : 'productos' }}</span>
            </span>
            <UiStatusBadge v-if="r.allergy" status="allergy" label="ALERGIA" size="sm" />
            <UiStatusBadge v-if="r.held" status="held" size="sm" />
            <UiStatusBadge v-else :status="r.urgency" :label="`${r.minutes} min`" size="sm" />
          </li>
        </ul>
        <p v-if="s.rows.length > SHOWN" class="mt-1 border-t border-line pt-2 text-sm font-semibold text-ink-muted">+{{ s.rows.length - SHOWN }} más en la TV</p>
        <UiEmptyState v-else-if="!s.rows.length" icon="check" title="Sin pedidos pendientes." class="!py-6" />
      </section>
    </div>
    <p v-if="loaded && stations.length && overall !== null" class="mt-3 text-sm text-ink-muted">
      Promedio general de hoy, enviado a recogido: <span class="tabular font-bold text-ink">{{ fmt(overall) }} min</span>
    </p>
  </div>
</template>
