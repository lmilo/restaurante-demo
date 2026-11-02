<script setup lang="ts">
/**
 * Pantalla de cocina: solo lectura, cero controles. Tickets en orden de llegada estricto en una
 * rejilla que crece por filas (nunca reordena), panel fijo a la derecha y barra de estado abajo.
 * Si no caben: compactación sin bajar la letra y franja "+N en cola" (useTicketFit).
 */
import { useKitchenBoard, ticketKey } from '~/composables/cocina/useKitchenBoard'
import { useTicketFit } from '~/composables/cocina/useTicketFit'

const props = defineProps<{ station?: string | null }>()

const session = useSession()
const board = useKitchenBoard(() => props.station)
const { station, others, tickets, thresholds, allDay, availability, extras, loaded, notice, stream, platesCount } = board

// Los umbrales de settings llegan con los tickets; la hora de pared usa la zona del negocio
const clock = useClock(() => session.settings.value?.timezone ?? 'America/Bogota')

const area = ref<HTMLElement | null>(null)
const keys = computed(() => tickets.value.map(ticketKey))
// Un ticket con ALERGIA no espera en la cola mientras haya forma de mostrarlo (useTicketFit)
const allergyKeys = computed(() => new Set(tickets.value.filter((t) => t.items.some((i) => i.allergy)).map(ticketKey)))
const fit = useTicketFit(area, keys, (k) => allergyKeys.value.has(k))
const { level, queuedKeys, slots, spans, dense, limit, measuring } = fit

// Posición de cada ticket: lo que aún no tiene lugar (o está en cola) se pinta oculto para poder medirlo
// Un ticket que recién obtiene lugar no viaja desde la esquina: su primer posicionamiento va sin transición
const settled = shallowRef(new Set<string>())
let frame = 0
watch(
  slots,
  (m) => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => (settled.value = new Set(m.keys())))
  },
  { flush: 'post' }
)
onBeforeUnmount(() => cancelAnimationFrame(frame))
// El ancho sale de `spans` (lo que se está midiendo); un ticket partido en columnas ocupa varias
function slotStyle(key: string) {
  const s = slots.value.get(key)
  const width = `${fit.widthOf(spans.value.get(key) ?? 1)}px`
  return s
    ? { width, transform: `translate(${s.x}px, ${s.y}px)`, ...(settled.value.has(key) ? {} : { transition: 'none' }) }
    : { width, visibility: 'hidden' as const, pointerEvents: 'none' as const }
}

// Un plato recogido encoge el ticket sin cambiar la lista: vuelve a medir
watch(extras, () => fit.schedule(), { flush: 'post' })
watch(
  () => tickets.value.map((t) => t.items.length).join(','),
  () => fit.schedule(),
  { flush: 'post' }
)

const queued = computed(() => tickets.value.filter((t) => queuedKeys.value.has(ticketKey(t))))
const title = computed(() => station.value?.name ?? 'Cocina')

useHead({ title: () => title.value })
onMounted(() => void session.loadMe().catch(() => {}))
</script>

<template>
  <div class="grid h-full select-none grid-cols-[minmax(0,1fr)_360px] grid-rows-[minmax(0,1fr)_auto] gap-x-6 gap-y-3">
    <section class="flex min-h-0 flex-col gap-3" aria-label="Tickets">
      <header class="flex h-14 shrink-0 items-center gap-4">
        <h1 class="caps flex items-center gap-3 text-kds-head leading-none">
          <Icon :name="/barra|bar\b/i.test(title) ? 'lucide:martini' : 'lucide:chef-hat'" class="size-9" aria-hidden="true" />
          {{ title }}
        </h1>
        <p class="text-kds-meta font-semibold text-ink-muted">
          <span class="tabular">{{ tickets.length }}</span> {{ tickets.length === 1 ? 'ticket' : 'tickets' }}
          · <span class="tabular">{{ platesCount }}</span> {{ platesCount === 1 ? 'producto' : 'productos' }}
        </p>
        <p v-if="others.length" class="min-w-0 truncate text-kds-meta font-semibold text-ink-muted" aria-label="Pedidos en otras estaciones">
          <Icon name="lucide:arrow-right-left" class="mr-1 inline size-5 align-[-2px]" aria-hidden="true" />
          <template v-for="(o, n) in others" :key="o.id">{{ n ? ' · ' : '' }}{{ o.name }} <span class="tabular font-extrabold text-ink">{{ o.count }}</span></template>
        </p>
        <time class="ml-auto font-mono text-kds-head font-bold leading-none">{{ clock }}</time>
      </header>

      <div ref="area" class="relative min-h-0 flex-1 overflow-hidden">
        <TransitionGroup name="kds-ticket" tag="div" class="absolute inset-0" appear>
          <CocinaTicket
            v-for="t in tickets"
            :key="ticketKey(t)"
            :data-key="ticketKey(t)"
            class="kds-slot absolute left-0 top-0"
            :style="slotStyle(ticketKey(t))"
            :ticket="t"
            :thresholds="thresholds"
            :extra="extras.get(ticketKey(t))"
            :level="level"
            :span="spans.get(ticketKey(t)) ?? 1"
            :dense="dense.has(ticketKey(t))"
            :max-height="!measuring && slots.get(ticketKey(t))?.clipped ? limit : null"
          />
        </TransitionGroup>

        <div v-if="loaded && !tickets.length" class="absolute inset-0 grid place-items-center">
          <UiEmptyState
            icon="chef-hat"
            :title="`Sin pedidos pendientes en ${title}.`"
            :description="others.length ? `Hay pedidos en ${others.map((o) => `${o.name} (${o.count})`).join(', ')}.` : undefined"
            size="kds"
          />
        </div>
      </div>

      <Transition name="kds-queue">
        <div v-if="queued.length" class="flex h-[52px] shrink-0 items-center gap-3 overflow-hidden rounded-sm bg-surface px-3" role="status">
          <span class="caps flex shrink-0 items-center gap-2 text-kds-meta leading-none">
            <Icon name="lucide:layers" class="size-6" aria-hidden="true" />
            <span class="tabular">+{{ queued.length }}</span> en cola
          </span>
          <div class="flex min-w-0 flex-1 gap-2 overflow-hidden">
            <CocinaQueueChip v-for="t in queued" :key="ticketKey(t)" :ticket="t" :thresholds="thresholds" />
          </div>
        </div>
      </Transition>
    </section>

    <CocinaSidePanel :all-day="allDay" :availability="availability" />

    <footer class="col-span-2 flex h-10 items-center gap-6 border-t border-line pt-2">
      <UiOnlineIndicator variant="bar" :status="stream.status.value" :last-event-at="stream.lastEventAt.value" :offline-since="stream.offlineSince.value" />
      <Transition name="kds-notice" mode="out-in">
        <p v-if="notice" :key="notice.id" class="flex items-center gap-2 text-kds-meta font-extrabold text-kds-mod-ink" aria-live="polite">
          <Icon name="lucide:ban" class="size-6" aria-hidden="true" />
          {{ notice.text }}
        </p>
      </Transition>
      <p class="ml-auto flex items-center gap-2 text-kds-meta font-semibold text-ink-muted">
        <Icon name="lucide:eye" class="size-5" aria-hidden="true" />
        Solo lectura · la mesera marca lo recogido
      </p>
    </footer>
  </div>
</template>

<style scoped>
/* Los demás tickets se deslizan a su nuevo lugar (solo transform); el que llega no viaja: aparece donde va */
.kds-slot {
  transition: transform var(--dur-kds-reflow) var(--ease-in-out);
}
.kds-ticket-enter-active {
  transition: opacity var(--dur-kds-enter) var(--ease-out);
}
.kds-ticket-enter-from {
  opacity: 0;
}
.kds-ticket-leave-active {
  transition: opacity var(--dur-kds-exit) var(--ease-in);
}
.kds-ticket-leave-to {
  opacity: 0;
}
.kds-queue-enter-active,
.kds-notice-enter-active {
  transition:
    opacity var(--dur-kds-enter) var(--ease-out),
    transform var(--dur-kds-enter) var(--ease-out);
}
.kds-queue-leave-active,
.kds-notice-leave-active {
  transition: opacity var(--dur-kds-exit) var(--ease-in);
}
.kds-queue-enter-from,
.kds-notice-enter-from {
  opacity: 0;
  transform: translateY(12px);
}
.kds-queue-leave-to,
.kds-notice-leave-to {
  opacity: 0;
}
</style>
