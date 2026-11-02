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
  /** Columnas que ocupa: un ticket más alto que la pantalla reparte sus platos entre varias */
  span?: number
  /** Solo si ni ocupando todas las columnas cabe: se recorta a esta altura y avisa cuántos platos no se ven */
  maxHeight?: number | null
  /** Último recurso antes de recortar: modificadores y notas a la letra del plato, sin versalitas */
  dense?: boolean
}>()
const span = computed(() => Math.max(1, props.span ?? 1))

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

// Para llevar: "L-56" con las dos últimas cifras del número de orden (cabe en una columna de TV).
// Cuenta en barra: el nombre del cliente (se corta si no cabe; el cronómetro no se mueve)
const table = computed(() => {
  const t = props.ticket
  if (t.channel === 'llevar') return `L-${String(t.orderNumber).slice(-2)}`
  if (t.channel === 'barra') return t.tabName ?? 'Barra'
  return `M${t.tableLabel ?? '?'}`
})
const tableSpoken = computed(() => accountLabel(props.ticket.channel, props.ticket.channel === 'barra' ? props.ticket.tabName : props.ticket.tableLabel, props.ticket.orderNumber))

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

// Red de seguridad: lo que no cabe ni en todas las columnas se lista por nombre al pie (nunca en silencio)
const root = ref<HTMLElement | null>(null)
const rest = ref<HTMLElement | null>(null)
const hidden = ref<{ id: string; label: string }[]>([])
const hiddenIds = computed(() => new Set(hidden.value.map((h) => h.id)))
async function countHidden() {
  hidden.value = []
  if (!props.maxHeight) return
  // El pie ocupa espacio y puede tapar otro plato: se recalcula hasta que el listado no cambie
  for (let round = 0; round < 4; round++) {
    await nextTick()
    if (!root.value) return
    const reserve = rest.value?.offsetHeight ?? 64
    const bottom = root.value.getBoundingClientRect().top + props.maxHeight - reserve
    const names = [...root.value.querySelectorAll<HTMLElement>('[data-plate]')]
      .filter((el) => el.getBoundingClientRect().bottom > bottom)
      .map((el) => ({ id: el.dataset.id!, label: el.dataset.plate! }))
    if (names.map((n) => n.id).join() === hidden.value.map((n) => n.id).join()) return
    hidden.value = names
  }
}
watch(() => [props.maxHeight, props.span, props.level, props.ticket.items.map((i) => i.id).join()], countHidden, { immediate: true, flush: 'post' })

function mods(i: KitchenTicketItem) {
  return [...i.modifiers.map((m) => m.name), ...i.quickNotes].join(' · ')
}
</script>

<template>
  <article ref="root" :aria-label="`${tableSpoken}, ${state.word.toLowerCase()}, ${label}`">
   <div class="kds-in relative flex min-w-0 flex-col overflow-hidden rounded-sm bg-surface text-ink *:shrink-0" :style="maxHeight ? { maxHeight: `${maxHeight}px` } : undefined">
    <span class="pointer-events-none absolute inset-0 z-10 rounded-sm" :style="{ boxShadow: state.ring || 'inset 0 0 0 1px var(--line)' }" aria-hidden="true" />
    <header :class="['relative flex flex-col', state.head, level === 0 ? 'gap-0.5 px-3.5 py-2' : 'px-3 py-1']">
      <span v-if="urgency === 'late'" class="kds-pulse pointer-events-none absolute inset-0 bg-white" aria-hidden="true" />
      <!-- Con poco ancho (nivel 1-2) "Nuevo" baja a su propia línea en vez de empujar el cronómetro -->
      <div :class="['relative flex items-center gap-x-2.5 gap-y-1', ticket.channel === 'barra' ? 'flex-nowrap' : 'flex-wrap']">
        <Icon :name="`lucide:${state.icon}`" class="size-7 shrink-0 [&_*]:stroke-[2.5]" aria-hidden="true" />
        <span :class="['whitespace-nowrap text-kds-head font-extrabold leading-none', ticket.channel === 'barra' ? 'min-w-0 truncate' : 'shrink-0']">{{ table }}</span>
        <span role="timer" data-timer class="ml-auto shrink-0 font-mono text-kds-head font-extrabold leading-none">{{ label }}</span>
        <span
          v-if="isNew && level > 0"
          class="caps rounded-xs bg-[var(--kds-new-bg)] px-2 py-1 text-[17px] leading-none text-[var(--kds-new-on)]"
        >Nuevo</span>
      </div>
      <div v-if="level === 0" class="relative flex items-center gap-2.5 text-kds-meta leading-tight">
        <span class="caps whitespace-nowrap">{{ ticket.allHeld ? 'En espera' : state.word }}</span>
        <span v-if="extra?.waiter" class="min-w-0 truncate font-semibold opacity-90">{{ extra.waiter }}</span>
        <span
          v-if="isNew"
          class="caps ml-auto rounded-xs bg-[var(--kds-new-bg)] px-2 py-0.5 text-[17px] text-[var(--kds-new-on)]"
        >Nuevo</span>
        <span v-if="span > 1" class="caps ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap">Sigue <Icon name="lucide:arrow-right" class="size-6" aria-hidden="true" /></span>
      </div>
    </header>

    <p
      v-if="ticket.orderNote"
      :class="['flex items-start gap-2 bg-kds-order-note-bg text-kds-order-note font-extrabold leading-tight text-[var(--kds-order-note-on)]', level === 0 ? 'px-3.5 py-2' : 'px-3 py-1']"
    >
      <Icon name="lucide:message-square-text" class="mt-0.5 size-7 shrink-0" aria-hidden="true" />
      <span class="min-w-0 break-words">{{ ticket.orderNote }}</span>
    </p>

    <div :class="['flex flex-col *:shrink-0', level === 0 ? 'gap-2.5 p-3' : 'gap-1.5 p-2']">
      <UiAllergyBlock v-for="i in allergies" :key="`a-${i.id}`" variant="kds" :note="i.allergy?.note" :seat="i.seat" :item="i.name" />

      <TransitionGroup
        name="kds-item"
        tag="ul"
        :class="span > 1 ? ['kds-split', level === 0 ? 'kds-split-gap-2' : 'kds-split-gap-1'] : ['flex flex-col', level === 0 ? 'gap-2' : 'gap-1']"
        :style="span > 1 ? { columnCount: span } : undefined"
      >
        <li v-for="i in active" :key="i.id" class="kds-collapse" :class="hiddenIds.has(i.id) && 'invisible'" :data-id="i.id" :data-plate="`${i.qty} ${i.name}`">
          <div class="kds-collapse-inner">
            <div :class="oneLine ? 'flex flex-wrap items-baseline gap-x-3' : ''">
              <p class="flex items-start gap-2 text-kds-item font-semibold leading-tight text-kds-item-ink">
                <Icon v-if="i.allergy" name="lucide:shield-alert" class="mt-0.5 size-6 shrink-0 text-[var(--kds-allergy-edge)]" aria-label="con alergia" />
                <span class="font-mono font-bold">{{ i.qty }}</span>
                <span class="min-w-0">{{ i.name }}</span>
              </p>
 <p v-if="i.allergy" class="caps mt-1 inline-flex items-center gap-1.5 rounded-xs bg-[var(--kds-allergy-bg)] px-2 py-0.5 text-[1.375rem] font-black leading-tight text-[var(--kds-allergy-on)]" :class="oneLine ? '' : 'ml-5'">
                <Icon name="lucide:shield-alert" class="size-5 shrink-0" aria-hidden="true" />Alergia: {{ i.allergy.note?.trim() || 'preguntar' }}
              </p>
              <p v-if="mods(i)" class="leading-[1.1] text-kds-mod-ink" :class="[dense ? 'text-kds-item font-extrabold' : 'caps text-kds-mod', oneLine ? '' : 'pl-5']">{{ mods(i) }}</p>
              <p v-if="i.notes" class="font-bold leading-[1.1] text-kds-note" :class="[dense ? 'text-kds-item' : 'text-[1.75rem]', oneLine ? '' : 'pl-5']">&ldquo;{{ i.notes }}&rdquo;</p>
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
          <li v-for="i in held" :key="i.id" :data-id="i.id" :data-plate="`${i.qty} ${i.name}`" :class="hiddenIds.has(i.id) && 'invisible'" class="text-kds-item font-semibold leading-tight text-kds-item-ink">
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
    <div
      v-if="hidden.length"
      ref="rest"
      role="status"
      class="absolute inset-x-0 bottom-0 z-20 flex items-start gap-2.5 bg-[var(--kds-late-head)] px-3.5 py-2 text-[var(--kds-late-on)]"
    >
      <Icon name="lucide:arrow-down" class="mt-0.5 size-7 shrink-0" aria-hidden="true" />
      <p class="min-w-0 text-kds-meta font-extrabold leading-tight">
        <span class="caps">+{{ hidden.length }} {{ hidden.length === 1 ? 'producto' : 'productos' }} más, salen al recoger:</span>
        {{ hidden.map((h) => h.label).join(' · ') }}
      </p>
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

/* Ticket partido: los platos fluyen entre columnas con un filete punteado que marca la continuación */
.kds-split {
  column-gap: 1.5rem;
  column-rule: 2px dashed var(--line-strong);
}
.kds-split > li {
  break-inside: avoid;
}
.kds-split-gap-2 > li {
  margin-bottom: 0.5rem;
}
.kds-split-gap-1 > li {
  margin-bottom: 0.25rem;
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
