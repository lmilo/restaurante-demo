<script setup lang="ts">
/** Panel fijo de la TV: all-day (lo enviado sin recoger, sumado por plato) y disponibilidad */
import type { AllDayResponse } from '~~/shared/types/api'
import type { AvailabilityEntry } from '~/composables/cocina/useKitchenBoard'

const props = defineProps<{ allDay: AllDayResponse['items']; availability: AvailabilityEntry[] }>()

const DAY_MAX = 9
const dayShown = computed(() => props.allDay.slice(0, DAY_MAX))
const dayMore = computed(() => props.allDay.length - DAY_MAX)

// Disponibilidad: primero los agotados (fichas que fluyen en líneas) y luego las porciones. Se muestran
// los que quepan en el alto real del panel y el resto se cuenta ("+N más"): nunca se recorta en silencio.
const entries = computed(() => [...props.availability].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'soldout' ? -1 : 1)))
const soldCount = computed(() => props.availability.filter((a) => a.kind === 'soldout').length)
const shown = ref(Number.POSITIVE_INFINITY)
const list = ref<HTMLElement | null>(null)
const shownEntries = computed(() => entries.value.slice(0, shown.value))
const hiddenEntries = computed(() => entries.value.slice(shown.value))
const hiddenSold = computed(() => hiddenEntries.value.filter((a) => a.kind === 'soldout').length)
const hiddenLabel = computed(() => {
  const sold = hiddenSold.value
  const rest = hiddenEntries.value.length - sold
  return [sold ? `${sold} ${sold === 1 ? 'agotado' : 'agotados'}` : '', rest ? `${rest} con porciones` : ''].filter(Boolean).join(' y ')
})

let fitting = false
async function fitAvailability() {
  if (fitting) return
  fitting = true
  try {
    shown.value = Number.POSITIVE_INFINITY
    await nextTick()
    const el = list.value
    if (!el) return
    let n = entries.value.length
    // Tanteo antes de pintar: quita de a uno desde el final hasta que todo (con la línea "+N más") quepa
    while (n > 0 && el.scrollHeight > el.clientHeight + 1) {
      n--
      shown.value = n
      await nextTick()
    }
  } finally {
    fitting = false
  }
}
let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(() => void fitAvailability())
  if (list.value) ro.observe(list.value)
  void document.fonts?.ready.then(fitAvailability)
})
onBeforeUnmount(() => ro?.disconnect())
watch(() => props.availability, () => void fitAvailability(), { flush: 'post' })
</script>

<template>
  <aside class="flex h-full min-h-0 flex-col gap-4 rounded-sm bg-surface p-4" aria-label="All-day y disponibilidad">
    <section class="flex min-h-0 flex-1 flex-col overflow-hidden" aria-label="All-day">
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

    <section class="flex max-h-[58%] min-h-0 shrink-0 flex-col overflow-hidden border-t-2 border-line-strong pt-3" aria-label="Disponibilidad">
      <h2 class="caps border-b-2 border-line-strong pb-2 text-kds-allday leading-none">Disponibilidad</h2>
      <div v-if="availability.length" class="mt-2 flex min-h-0 flex-1 flex-col gap-2 overflow-hidden" aria-live="polite">
        <p v-if="soldCount" class="flex shrink-0 items-center gap-2"><UiStatusBadge status="soldout" /><span class="tabular text-kds-meta font-extrabold text-danger-fg">{{ soldCount }}</span></p>
        <ul ref="list" class="flex min-h-0 flex-1 flex-wrap content-start gap-1.5 overflow-hidden">
          <template v-for="a in shownEntries" :key="a.id">
            <li v-if="a.kind === 'soldout'" class="max-w-full truncate rounded-xs bg-surface-2 px-1.5 py-1 text-[19px] font-bold leading-none text-ink-muted line-through decoration-2">{{ a.name }}</li>
            <li v-else class="flex w-full items-center justify-between gap-2 pt-1">
              <span class="min-w-0 truncate text-kds-meta font-bold leading-tight text-kds-item-ink">{{ a.name }}</span>
              <UiStatusBadge status="portions" :count="a.portions ?? 0" />
            </li>
          </template>
          <li v-if="hiddenEntries.length" class="w-full pt-1 text-kds-meta font-extrabold leading-tight text-danger-fg">+{{ hiddenEntries.length }} más: {{ hiddenLabel }}</li>
        </ul>
      </div>
      <p v-else class="mt-3 text-kds-meta font-semibold text-ink-muted">Todo disponible.</p>
    </section>
  </aside>
</template>
