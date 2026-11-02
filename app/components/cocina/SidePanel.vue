<script setup lang="ts">
/** Panel fijo de la TV: all-day (lo enviado sin recoger, sumado por plato) y disponibilidad */
import type { AllDayResponse } from '~~/shared/types/api'
import type { AvailabilityEntry } from '~/composables/cocina/useKitchenBoard'

const props = defineProps<{ allDay: AllDayResponse['items']; availability: AvailabilityEntry[] }>()

const DAY_MAX = 9
const AV_MAX = 8
const dayShown = computed(() => props.allDay.slice(0, DAY_MAX))
const dayMore = computed(() => props.allDay.length - DAY_MAX)
const avShown = computed(() => props.availability.slice(0, AV_MAX))
const avMore = computed(() => props.availability.length - AV_MAX)
</script>

<template>
  <aside class="flex h-full min-h-0 flex-col gap-4 rounded-sm bg-surface p-4" aria-label="All-day y disponibilidad">
    <section class="flex min-h-0 flex-[3] flex-col overflow-hidden" aria-label="All-day">
      <h2 class="caps flex items-baseline justify-between gap-2 border-b-2 border-line-strong pb-2 text-kds-allday leading-none">
        All-day <span class="text-kds-meta font-semibold normal-case tracking-normal text-ink-muted">sin recoger</span>
      </h2>
      <ul v-if="allDay.length" class="mt-2 flex min-h-0 flex-col gap-2 overflow-hidden">
        <li v-for="(p, n) in dayShown" :key="p.productId">
          <p class="flex items-baseline gap-3 text-kds-allday font-bold leading-tight text-kds-item-ink">
            <span class="w-9 shrink-0 text-right font-mono font-extrabold text-ink">{{ p.qty }}</span>
            <span class="min-w-0 truncate">{{ p.name }}</span>
          </p>
          <ul v-if="n < 5 && p.variants.length > 1" class="pl-12">
            <li v-for="v in p.variants.slice(0, 3)" :key="v.modifiers.join('|')" class="caps truncate text-kds-meta leading-tight text-kds-mod-ink">
              <span class="font-mono">{{ v.qty }}</span> {{ v.modifiers.join(' · ') || 'Sencillo' }}
            </li>
          </ul>
          <p v-if="p.heldQty" class="caps pl-12 text-kds-meta leading-tight text-kds-hold">{{ p.heldQty }} en espera</p>
        </li>
        <li v-if="dayMore > 0" class="pl-12 text-kds-meta font-semibold text-ink-muted">+{{ dayMore }} más</li>
      </ul>
      <p v-else class="mt-3 text-kds-meta font-semibold text-ink-muted">Nada pendiente.</p>
    </section>

    <section class="flex min-h-0 flex-[2] flex-col overflow-hidden border-t-2 border-line-strong pt-3" aria-label="Disponibilidad">
      <h2 class="caps border-b-2 border-line-strong pb-2 text-kds-allday leading-none">Disponibilidad</h2>
      <ul v-if="availability.length" class="mt-2 flex min-h-0 flex-col gap-2 overflow-hidden" aria-live="polite">
        <li v-for="a in avShown" :key="a.id" class="flex items-center justify-between gap-2">
          <span :class="['min-w-0 line-clamp-2 text-kds-meta font-bold leading-tight', a.kind === 'soldout' ? 'text-ink-muted line-through decoration-2' : 'text-kds-item-ink']">{{ a.name }}</span>
          <UiStatusBadge v-if="a.kind === 'soldout'" status="soldout" />
          <UiStatusBadge v-else status="portions" :count="a.portions ?? 0" />
        </li>
        <li v-if="avMore > 0" class="text-kds-meta font-semibold text-ink-muted">+{{ avMore }} más</li>
      </ul>
      <p v-else class="mt-3 text-kds-meta font-semibold text-ink-muted">Todo disponible.</p>
    </section>
  </aside>
</template>
