<script setup lang="ts">
/**
 * Cronómetro vivo "mm:ss" desde `start` (ISO). Comparte un solo reloj con toda la app.
 * Con `thresholds` pinta la urgencia con icono + color (a tiempo · atención · tarde).
 * Para pintarlo distinto (cabecera del ticket de cocina) usa el slot: { label, urgency, minutes }.
 *
 *   <UiElapsed :start="ticket.startedAt" :thresholds="thresholds" />
 *   <UiElapsed :start="item.sentAt" v-slot="{ label, urgency }">…</UiElapsed>
 *
 * En cocina sincroniza antes la hora con syncServerTime(response.serverTime).
 */
// La raíz es un slot (fragmento): las clases del padre van al <span> por defecto, no se pierden
defineOptions({ inheritAttrs: false })
const props = withDefaults(
  defineProps<{ start: string | null | undefined; thresholds?: { warnMin: number; lateMin: number } | null; showIcon?: boolean }>(),
  { showIcon: true }
)
const { label, urgency, minutes, seconds } = useElapsed(
  () => props.start,
  () => props.thresholds
)

const ICON = { ok: 'clock', warn: 'triangle-alert', late: 'octagon-alert' } as const
const TONE = { ok: 'text-ink', warn: 'text-warning-fg', late: 'text-danger-fg' } as const
const WORD = { ok: 'a tiempo', warn: 'atención', late: 'tarde' } as const
</script>

<template>
  <slot :label="label" :urgency="urgency" :minutes="minutes" :seconds="seconds">
    <span
      v-bind="$attrs"
      role="timer"
      :aria-label="`${minutes} minutos${thresholds ? `, ${WORD[urgency]}` : ''}`"
      :class="['inline-flex items-center gap-1.5 font-mono font-bold', thresholds && TONE[urgency]]"
    >
      <Icon v-if="showIcon" :name="`lucide:${thresholds ? ICON[urgency] : 'timer'}`" class="size-[1.1em] shrink-0" aria-hidden="true" />
      <span data-timer>{{ label }}</span>
    </span>
  </slot>
</template>
