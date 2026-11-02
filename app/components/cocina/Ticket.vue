<script setup lang="ts">
/**
 * Ticket de la TV de cocina (solo lectura). Jerarquía invertida: lo que cambia el plato pesa más
 * que el nombre: cabecera, nota de la orden, ALERGIA, modificadores y notas, y al final el plato.
 * `level` es la compactación por falta de espacio: 1 quita la mesera y funde la fila de estado con
 * la cabecera; 2 pasa los tickets de 1-2 platos a una línea por plato. La letra nunca cambia.
 */
import type { KitchenTicket, KitchenTicketItem } from '~~/shared/types/api'
import type { TicketExtra } from '~/composables/cocina/useKitchenBoard'
import { courseName, formatTimer } from '~/composables/cocina/useKitchenBoard'

const props = defineProps<{
  ticket: KitchenTicket
  thresholds: { warnMin: number; lateMin: number }
  extra?: TicketExtra
  level: 0 | 1 | 2
}>()

const NEW_MS = 60_000

// Con todo retenido el reloj aún no corre de verdad: no escala a "tarde" por una espera pedida
const { seconds, urgency } = useElapsed(
  () => props.ticket.startedAt,
  () => (props.ticket.allHeld ? null : props.thresholds)
)
const label = computed(() => formatTimer(seconds.value))
const now = useNow()
const isNew = computed(() => now.value - Date.parse(props.ticket.sentAt) < NEW_MS)

const STATE = {
  ok: { icon: 'clock', word: 'A tiempo', head: 'bg-kds-normal text-[var(--kds-normal-on)]', ring: '' },
  warn: { icon: 'triangle-alert', word: 'Atención', head: 'bg-kds-attn stripe text-[var(--kds-attn-on)]', ring: 'inset 0 0 0 3px var(--kds-attn-edge)' },
  late: { icon: 'octagon-alert', word: 'Tarde', head: 'bg-kds-late stripe text-[var(--kds-late-on)]', ring: 'inset 0 0 0 5px var(--kds-late-edge)' }
} as const
const state = computed(() => STATE[urgency.value])

// Para llevar: "L-56" con las dos últimas cifras del número de orden (cabe en una columna de TV)
const table = computed(() => (props.ticket.channel === 'llevar' ? `L-${String(props.ticket.orderNumber).slice(-2)}` : `M${props.ticket.tableLabel ?? '?'}`))
const tableSpoken = computed(() => (props.ticket.channel === 'llevar' ? `Para llevar ${props.ticket.orderNumber}` : `Mesa ${props.ticket.tableLabel}`))

const active = computed(() => props.ticket.items.filter((i) => !i.held))
const held = computed(() => props.ticket.items.filter((i) => i.held))
const allergies = computed(() => props.ticket.items.filter((i) => i.allergy))
const heldCourses = computed(() => [...new Set(held.value.map((i) => i.course))].sort().map(courseName).join(' y '))

const pickedQty = computed(() => (props.extra?.picked ?? []).reduce((n, p) => n + p.qty, 0))
const totalQty = computed(() => pickedQty.value + props.ticket.items.reduce((n, i) => n + i.qty, 0))
const DOTS_MAX = 12
const dots = computed(() => {
  const total = Math.min(totalQty.value, DOTS_MAX)
  const filled = totalQty.value > DOTS_MAX ? Math.round((pickedQty.value / totalQty.value) * DOTS_MAX) : pickedQty.value
  return Array.from({ length: total }, (_, i) => i < filled)
})
const pickedNames = computed(() => (props.extra?.picked ?? []).map((p) => `${p.qty} ${p.name}`).join(', '))

// Nivel 2: el plato y sus modificadores comparten línea (misma letra, una línea menos por plato)
const oneLine = computed(() => props.level === 2)

function mods(i: KitchenTicketItem) {
  return [...i.modifiers.map((m) => m.name), ...i.quickNotes].join(' · ')
}
</script>

<template>
  <article :aria-label="`${tableSpoken}, ${state.word.toLowerCase()}, ${label}`">
   <div class="kds-in relative flex min-w-0 flex-col overflow-hidden rounded-sm bg-surface text-ink">
    <span class="pointer-events-none absolute inset-0 z-10 rounded-sm" :style="{ boxShadow: state.ring || 'inset 0 0 0 1px var(--line)' }" aria-hidden="true" />
    <header :class="['relative flex flex-col', state.head, level === 0 ? 'gap-0.5 px-3.5 py-2' : 'px-3 py-1']">
      <span v-if="urgency === 'late'" class="kds-pulse pointer-events-none absolute inset-0 bg-white" aria-hidden="true" />
      <div class="relative flex items-center gap-2.5">
        <Icon :name="`lucide:${state.icon}`" class="size-7 shrink-0 [&_*]:stroke-[2.5]" aria-hidden="true" />
        <span class="whitespace-nowrap text-kds-head font-extrabold leading-none">{{ table }}</span>
        <span
          v-if="isNew && level > 0"
          class="caps rounded-xs bg-[var(--kds-new-bg)] px-2 py-1 text-[17px] leading-none text-[var(--kds-new-on)]"
        >Nuevo</span>
        <span role="timer" data-timer class="ml-auto font-mono text-kds-head font-extrabold leading-none">{{ label }}</span>
      </div>
      <div v-if="level === 0" class="relative flex items-center gap-2.5 text-kds-meta leading-tight">
        <span class="caps">{{ ticket.allHeld ? 'En espera' : state.word }}</span>
        <span v-if="extra?.waiter" class="min-w-0 truncate font-semibold opacity-90">{{ extra.waiter }}</span>
        <span
          v-if="isNew"
          class="caps ml-auto rounded-xs bg-[var(--kds-new-bg)] px-2 py-0.5 text-[17px] text-[var(--kds-new-on)]"
        >Nuevo</span>
      </div>
    </header>

    <p
      v-if="ticket.orderNote"
      :class="['flex items-start gap-2 bg-kds-order-note-bg text-kds-order-note font-extrabold leading-tight text-[var(--kds-order-note-on)]', level === 0 ? 'px-3.5 py-2' : 'px-3 py-1']"
    >
      <Icon name="lucide:message-square-text" class="mt-0.5 size-7 shrink-0" aria-hidden="true" />
      <span class="min-w-0 break-words">{{ ticket.orderNote }}</span>
    </p>

    <div :class="['flex min-h-0 flex-col', level === 0 ? 'gap-2.5 p-3' : 'gap-1.5 p-2']">
      <UiAllergyBlock v-for="i in allergies" :key="`a-${i.id}`" variant="kds" :note="i.allergy?.note" :seat="i.seat" />

      <TransitionGroup name="kds-item" tag="ul" class="flex flex-col" :class="level === 0 ? 'gap-2' : 'gap-1'">
        <li v-for="i in active" :key="i.id" class="kds-collapse">
          <div class="kds-collapse-inner">
            <div :class="oneLine ? 'flex flex-wrap items-baseline gap-x-3' : ''">
              <p class="flex items-start gap-2 text-kds-item font-semibold leading-tight text-kds-item-ink">
                <Icon v-if="i.allergy" name="lucide:shield-alert" class="mt-0.5 size-6 shrink-0 text-[var(--kds-allergy-edge)]" aria-label="con alergia" />
                <span class="font-mono font-bold">{{ i.qty }}</span>
                <span class="min-w-0">{{ i.name }}</span>
              </p>
              <p v-if="mods(i)" class="caps text-kds-mod leading-[1.1] text-kds-mod-ink" :class="oneLine ? '' : 'pl-5'">{{ mods(i) }}</p>
              <p v-if="i.notes" class="text-[1.75rem] font-bold leading-[1.1] text-kds-note" :class="oneLine ? '' : 'pl-5'">&ldquo;{{ i.notes }}&rdquo;</p>
            </div>
          </div>
        </li>
      </TransitionGroup>

      <section
        v-if="held.length"
        class="rounded-xs border-2 border-dashed border-[var(--kds-hold)] px-3 py-1.5"
        aria-label="Cursos en espera"
      >
        <p class="caps flex items-center gap-2 text-[1.375rem] leading-tight text-kds-hold">
          <Icon name="lucide:hourglass" class="size-6 shrink-0" aria-hidden="true" />
          En espera · {{ heldCourses }}: la mesera lo dispara
        </p>
        <ul class="mt-1 opacity-80">
          <li v-for="i in held" :key="i.id" class="text-kds-item font-semibold leading-tight text-kds-item-ink">
            <span class="mr-2 font-mono font-bold">{{ i.qty }}</span>{{ i.name }}
          </li>
        </ul>
      </section>

      <footer
        v-if="pickedQty > 0"
        class="flex items-start gap-2.5 border-t-2 border-dotted border-line-strong pt-2 text-kds-meta font-semibold leading-tight text-[var(--kds-picked)]"
      >
        <span class="mt-1.5 flex shrink-0 gap-1" aria-hidden="true">
          <span v-for="(on, n) in dots" :key="n" :class="['size-3 rounded-pill', on ? 'bg-[var(--kds-picked)]' : 'border-2 border-[var(--kds-picked)]']" />
        </span>
        <span class="min-w-0"><span class="font-extrabold">{{ pickedQty }} de {{ totalQty }}</span> · ya salieron: {{ pickedNames }}</span>
      </footer>
    </div>
   </div>
  </article>
</template>

<style scoped>
/* Entrada: fundido + 12 px hacia arriba (el fundido lo da la transición del contenedor) */
@keyframes kds-in {
  from {
    transform: translateY(12px);
  }
}
.kds-in {
  animation: kds-in var(--dur-kds-enter, 260ms) var(--ease-out) both;
}
@media (prefers-reduced-motion: reduce) {
  .kds-in {
    animation: none;
  }
}
@keyframes kds-pulse {
  0%,
  100% {
    opacity: 0;
  }
  50% {
    opacity: 0.2;
  }
}
.kds-pulse {
  animation: kds-pulse var(--dur-kds-pulse, 1600ms) ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .kds-pulse {
    animation: none;
  }
}

/* El plato recogido se colapsa con grid-template-rows (no fuerza reflujo del resto) */
.kds-collapse {
  display: grid;
  grid-template-rows: 1fr;
}
.kds-collapse-inner {
  min-height: 0;
  overflow: hidden;
}
.kds-item-leave-active {
  transition:
    grid-template-rows var(--dur-kds-exit) var(--ease-in),
    opacity var(--dur-kds-exit) var(--ease-in);
}
.kds-item-leave-to {
  grid-template-rows: 0fr;
  opacity: 0;
}
</style>
