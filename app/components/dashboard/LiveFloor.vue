<script setup lang="ts">
/** Pestaña Salón: mesas que necesitan atención y carga por mesera. Cada fila abre la mesa. */
import type { LiveTableRow, LiveWaiter } from '~/composables/dashboard/useLive'
import { ANOTHER_ROUND_MIN } from '~/composables/dashboard/useLive'

const props = defineProps<{
  loaded: boolean
  thresholds: { warnMin: number; lateMin: number }
  noSend: LiveTableRow[]
  billWaiting: LiveTableRow[]
  anotherRound: LiveTableRow[]
  waiters: LiveWaiter[]
}>()

const groups = computed(() => [
  { id: 'bill', title: 'Pidieron la cuenta', hint: 'Sin cobrar', icon: 'receipt', rows: props.billWaiting, urgent: true, empty: 'Ninguna cuenta espera cobro.' },
  { id: 'nosend', title: 'Sentadas sin pedir', hint: 'Desde que se abrió la mesa', icon: 'armchair', rows: props.noSend, urgent: true, empty: 'Todas las mesas abiertas ya pidieron.' },
  { id: 'round', title: 'Otra ronda', hint: `${ANOTHER_ROUND_MIN} min o más desde el último envío`, icon: 'refresh-cw', rows: props.anotherRound, urgent: false, empty: 'Nadie lleva mucho sin pedir.' }
])
const level = (min: number, urgent: boolean) => (urgent ? urgencyFor(min * 60, props.thresholds) : 'info')
</script>

<template>
  <div>
    <div v-if="!loaded" class="grid gap-4 lg:grid-cols-2">
      <UiSkeleton class="block h-44 w-full" />
      <UiSkeleton class="block h-44 w-full" />
    </div>
    <div v-else class="grid gap-4 lg:grid-cols-2">
      <section v-for="g in groups" :key="g.id" class="rounded-card border border-line bg-bg p-4" :aria-label="g.title">
        <header class="mb-2">
          <h3 class="flex items-center gap-2 text-lg font-extrabold">
            <Icon :name="`lucide:${g.icon}`" class="size-5 text-ink-muted" aria-hidden="true" />{{ g.title }}
            <span class="tabular rounded-pill bg-surface-2 px-2 py-0.5 text-xs font-black">{{ g.rows.length }}</span>
          </h3>
          <p class="text-sm text-ink-muted">{{ g.hint }}</p>
        </header>
        <ul v-if="g.rows.length" class="divide-y divide-line border-t border-line">
          <li v-for="r in g.rows" :key="r.tableId">
            <NuxtLink
              :to="{ path: '/mesera', query: { mesa: r.tableId } }"
              class="-mx-2 flex items-center gap-3 rounded-control px-2 py-2.5 no-underline transition-colors duration-(--dur-fast) hover:bg-surface-2 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <span class="min-w-0 flex-1">
                <span class="block truncate font-bold">Mesa {{ r.label }}</span>
                <span class="block truncate text-sm text-ink-muted">{{ r.waiter ?? 'Mesera sin identificar' }}<template v-if="r.detail"> · {{ r.detail }}</template></span>
              </span>
              <UiStatusBadge :status="level(r.minutes, g.urgent)" :label="`${r.minutes} min`" size="sm" />
              <Icon name="lucide:chevron-right" class="size-5 shrink-0 text-ink-muted" aria-hidden="true" />
            </NuxtLink>
          </li>
        </ul>
        <p v-else class="flex items-center gap-2 border-t border-line pt-3 text-[15px] text-ink-muted">
          <Icon name="lucide:check" class="size-5 text-success" aria-hidden="true" />{{ g.empty }}
        </p>
      </section>

      <section class="rounded-card border border-line bg-bg p-4" aria-label="Carga por mesera">
        <header class="mb-2">
          <h3 class="flex items-center gap-2 text-lg font-extrabold"><Icon name="lucide:users" class="size-5 text-ink-muted" aria-hidden="true" />Carga por mesera</h3>
          <p class="text-sm text-ink-muted">Mesas a cargo y platos en cocina sin recoger</p>
        </header>
        <table v-if="waiters.length" class="w-full text-left text-[15px]">
          <thead>
            <tr class="border-b border-line-strong text-sm text-ink-muted">
              <th scope="col" class="py-2 font-bold">Mesera</th>
              <th scope="col" class="py-2 pl-3 text-right font-bold">Mesas</th>
              <th scope="col" class="py-2 pl-3 text-right font-bold">Platos</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="w in waiters" :key="w.name" class="border-b border-line last:border-0">
              <th scope="row" class="py-2.5 font-semibold">{{ w.name }}</th>
              <td class="tabular py-2.5 pl-3 text-right">{{ w.tables }}</td>
              <td class="tabular py-2.5 pl-3 text-right">{{ w.plates }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="flex items-center gap-2 border-t border-line pt-3 text-[15px] text-ink-muted">
          <Icon name="lucide:armchair" class="size-5" aria-hidden="true" />No hay mesas abiertas ni platos en cocina.
        </p>
      </section>
    </div>
  </div>
</template>
