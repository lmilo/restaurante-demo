<script setup lang="ts">
/**
 * Una mesa del mapa (LAYOUT.md §Mapa de mesas). Estado = fondo + borde + icono + palabra,
 * nunca solo color. 104×88 mínimo, número a 28 px/800.
 */
import type { TableView } from '~~/shared/types/api'

const props = defineProps<{
  table: TableView
  /** Minutos sin recoger de esta mesa (de pickups/pending), si pasó el umbral */
  overdueMinutes?: number | null
  /** Pedidos guardados sin conexión para esta mesa */
  queued?: number
  parentLabel?: string | null
}>()
defineEmits<{ select: [] }>()

const counts = computed(() => props.table.order?.counts)
const overdue = computed(() => (counts.value?.overdue ?? 0) > 0)
const guests = computed(() => props.table.order?.guests)
const now = useNow()
/** Minutos que lleva en cocina lo más viejo sin recoger */
const kitchenMin = computed(() => {
  const since = props.table.order?.kitchenSince
  return since ? Math.max(0, Math.floor((now.value - Date.parse(since)) / 60000)) : null
})

const view = computed(() => {
  const t = props.table
  if (t.parentTableId) return { key: 'merged', bg: 'bg-table-busy', border: 'border-2 border-action', icon: 'link', text: `Unida a ${props.parentLabel ?? 'otra mesa'}`, sub: '' }
  if (overdue.value) {
    const m = props.overdueMinutes
    return { key: 'overdue', bg: 'bg-warning-bg', border: 'border-[3px] border-warning', icon: 'timer', text: m ? `${m} min` : 'Atrasada', sub: `sin recoger · ${counts.value!.inKitchen}` }
  }
  if (t.state === 'pidio_cuenta') return { key: 'bill', bg: 'bg-table-bill', border: 'border-2 border-brand', icon: 'receipt-text', text: 'Cuenta', sub: '' }
  if (t.state === 'en_cocina') {
    const done = counts.value?.pickedUp ?? 0
    const all = (counts.value?.inKitchen ?? 0) + done
    // Minutos primero y corto: la tarjeta mide 104 px y no debe crecer más que sus vecinas
    // Espacios duros: si no cabe, corta en el «·» y no en medio de «1 de 3»
    const mins = kitchenMin.value !== null ? `${kitchenMin.value}\u00a0min · ` : ''
    const count = done ? `${done}\u00a0de\u00a0${all}` : `${all}\u00a0${all === 1 ? 'plato' : 'platos'}`
    return { key: 'kitchen', bg: 'bg-table-kitchen', border: 'border-2 border-warning-fg', icon: 'chef-hat', text: 'En cocina', sub: `${mins}${count}` }
  }
  if (t.state === 'ocupada') return { key: 'busy', bg: 'bg-table-busy', border: 'border-2 border-action', icon: 'users', text: guests.value ? `Ocupada · ${guests.value} pers.` : 'Ocupada', sub: '' }
  return { key: 'free', bg: 'bg-table-free', border: 'border border-line-strong', icon: '', text: 'Libre', sub: '' }
})
</script>

<template>
  <button
    type="button"
    :class="[
      'relative flex min-h-[88px] min-w-[104px] flex-col items-start justify-between gap-1 rounded-card p-3 text-left',
      'transition-[transform,filter] duration-(--dur-fast) ease-out active:scale-[.98] hover:brightness-[.98]',
      'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
      view.bg, view.border
    ]"
    :aria-label="`Mesa ${table.label}: ${view.text}${view.sub ? ', ' + view.sub : ''}${queued ? ', pedido por enviar' : ''}`"
    @click="$emit('select')"
  >
    <span class="flex w-full items-start justify-between">
      <span class="text-[28px] font-extrabold leading-none tabular">{{ table.label }}</span>
      <span v-if="queued" class="inline-flex items-center gap-1 rounded-pill bg-warning px-2 py-1 text-xs font-extrabold text-on-warning" title="Pedido por enviar">
        <Icon name="lucide:clock" class="size-3.5" aria-hidden="true" />
        Por enviar
      </span>
    </span>
    <span class="flex flex-col gap-0.5 text-[14px] font-bold leading-tight">
      <span class="inline-flex items-center gap-1.5 whitespace-nowrap">
        <Icon v-if="view.icon" :name="`lucide:${view.icon}`" class="size-4 shrink-0" aria-hidden="true" />
        {{ view.text }}
      </span>
      <span v-if="view.sub" class="font-semibold text-ink-muted">{{ view.sub }}</span>
    </span>
  </button>
</template>
