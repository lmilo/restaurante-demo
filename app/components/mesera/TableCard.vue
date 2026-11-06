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
  /** Cuenta pausada: no se abre una mesa libre (el motivo lo da el aviso del mapa) */
  disabled?: boolean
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
    // Minutos primero y corto: la tarjeta mide 104 px y no debe crecer más que sus vecinas.
    // Dos piezas sin separador: si no caben en una línea la segunda baja entera y no queda un «·» colgando.
    // Platos = unidades (qty) cuando el servidor las manda; si no, líneas del pedido.
    const c = counts.value as (typeof counts.value & { inKitchenQty?: number; pickedUpQty?: number }) | undefined
    const doneQty = c?.pickedUpQty ?? done
    const allQty = (c?.inKitchenQty ?? counts.value?.inKitchen ?? 0) + doneQty
    const parts = [
      ...(kitchenMin.value !== null ? [`${kitchenMin.value}\u00a0min`] : []),
      doneQty ? `${doneQty}\u00a0de\u00a0${allQty}` : `${allQty}\u00a0${allQty === 1 ? 'producto' : 'productos'}`
    ]
    return { key: 'kitchen', bg: 'bg-table-kitchen', border: 'border-2 border-warning-fg', icon: 'hourglass', text: 'Preparando', sub: parts.join(', '), parts }
  }
  if (t.state === 'ocupada') return { key: 'busy', bg: 'bg-table-busy', border: 'border-2 border-action', icon: 'users', text: 'Ocupada', sub: guests.value ? `${guests.value} pers.` : '' }
  return { key: 'free', bg: 'bg-table-free', border: 'border border-line-strong', icon: '', text: 'Libre', sub: '' }
})
</script>

<template>
  <button
    type="button"
    :disabled="disabled"
    :class="[
      disabled && 'cursor-not-allowed opacity-50',
      'relative flex min-h-[88px] min-w-[104px] flex-col items-start justify-between gap-1 rounded-card p-3 text-left',
      'transition-[transform,filter] duration-(--dur-fast) ease-out active:scale-[.98] hover:brightness-[.98]',
      'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
      view.bg, view.border
    ]"
    :aria-label="`Mesa ${table.label}: ${view.text}${view.sub ? ', ' + view.sub : ''}${table.order?.channel === 'qr' ? ', pedido desde el QR' : ''}${queued ? ', pedido por enviar' : ''}`"
    @click="$emit('select')"
  >
    <span class="flex w-full items-start justify-between">
      <span class="text-[28px] font-extrabold leading-none tabular">{{ table.label }}</span>
      <span v-if="table.order?.channel === 'qr'" class="inline-flex items-center gap-1 rounded-pill bg-info-bg px-2 py-1 text-xs font-extrabold text-info-fg" title="La abrió el cliente desde el QR">
        <Icon name="lucide:qr-code" class="size-3.5" aria-hidden="true" />
        QR
      </span>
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
      <span v-if="'parts' in view" class="flex flex-wrap gap-x-1.5 font-semibold text-ink-muted"><span v-for="p in view.parts" :key="p">{{ p }}</span></span>
      <span v-else-if="view.sub" class="font-semibold text-ink-muted">{{ view.sub }}</span>
    </span>
  </button>
</template>
