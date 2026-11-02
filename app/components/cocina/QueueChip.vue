<script setup lang="ts">
/** Ticket en cola: mesa, cronómetro y el estado por icono + color (toma el color si pasa a atención o tarde) */
import type { KitchenTicket } from '~~/shared/types/api'
import { formatTimer } from '~/composables/cocina/useKitchenBoard'

const props = defineProps<{ ticket: KitchenTicket; thresholds: { warnMin: number; lateMin: number } }>()
const { seconds, urgency } = useElapsed(
  () => props.ticket.startedAt,
  () => (props.ticket.allHeld ? null : props.thresholds)
)
const label = computed(() => formatTimer(seconds.value))
const ICON = { ok: 'clock', warn: 'triangle-alert', late: 'octagon-alert' } as const
const CLS = {
  ok: 'bg-surface-2 text-ink',
  warn: 'bg-kds-attn stripe text-[var(--kds-attn-on)]',
  late: 'bg-kds-late stripe text-[var(--kds-late-on)]'
} as const
const allergy = computed(() => props.ticket.items.some((i) => i.allergy))
const table = computed(() =>
  props.ticket.channel === 'llevar' ? `L-${String(props.ticket.orderNumber).slice(-2)}` : props.ticket.channel === 'barra' ? (props.ticket.tabName ?? 'Barra').slice(0, 10) : `M${props.ticket.tableLabel ?? '?'}`
)
</script>

<template>
  <span :class="['inline-flex shrink-0 items-center gap-1.5 rounded-xs px-2.5 py-1 text-kds-meta font-extrabold leading-none', CLS[urgency]]">
    <Icon :name="`lucide:${ICON[urgency]}`" class="size-5" aria-hidden="true" />
    {{ table }}
    <span v-if="allergy" class="caps inline-flex items-center gap-1 rounded-xs bg-[var(--kds-allergy-bg)] px-1.5 py-0.5 text-[var(--kds-allergy-on)]">
      <Icon name="lucide:shield-alert" class="size-5" aria-hidden="true" />Alergia
    </span>
    <span data-timer class="font-mono font-bold">{{ label }}</span>
  </span>
</template>
