<script setup lang="ts">
/**
 * Etiqueta de estado: palabra + icono, nunca solo color. Cambia de forma según la superficie:
 * carta "Agotado hoy" (pill oscuro), personal "Agotado" (gris), cocina "AGOTADO" (crema, recta).
 *
 *   <UiStatusBadge status="soldout" />
 *   <UiStatusBadge status="portions" :count="3" />          // "Quedan 3" (ancho fijo: no mueve el layout)
 *   <UiStatusBadge status="allergen" label="Lácteos" />     // alérgeno en la carta
 *   <UiStatusBadge status="allergy" label="Maní" />          // alergia del pedido (rojo)
 *   <UiStatusBadge status="late" label="25 min" />
 */
export type BadgeStatus =
  | 'soldout'
  | 'portions'
  | 'allergen'
  | 'allergy'
  | 'held'
  | 'ok'
  | 'warn'
  | 'late'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'neutral'

const props = withDefaults(
  defineProps<{ status: BadgeStatus; label?: string; count?: number; icon?: string | false; size?: 'sm' | 'md' }>(),
  { size: 'md' }
)

const surface = useSurface()

const DEFAULTS: Record<BadgeStatus, { icon: string; label: string; cls: string }> = {
  soldout: { icon: 'ban', label: 'Agotado', cls: 'bg-soldout-bg text-soldout-fg' },
  portions: { icon: 'hourglass', label: 'Quedan', cls: 'bg-portions-bg text-portions-fg' },
  allergen: { icon: 'wheat-off', label: 'Alérgeno', cls: 'bg-[var(--allergen-bg,var(--info-bg))] text-[var(--allergen-fg,var(--info-fg))]' },
  allergy: { icon: 'shield-alert', label: 'Alergia', cls: 'bg-danger-bg text-danger-fg cocina:bg-[var(--kds-allergy-bg)] cocina:text-[var(--kds-allergy-on)]' },
  held: { icon: 'hourglass', label: 'En espera', cls: 'bg-surface-2 text-ink border border-dashed border-line-strong cocina:text-[var(--kds-hold)] cocina:border-[var(--kds-hold)] cocina:bg-transparent' },
  ok: { icon: 'clock', label: 'A tiempo', cls: 'bg-surface-2 text-ink cocina:bg-[var(--kds-normal-head)] cocina:text-[var(--kds-normal-on)]' },
  warn: { icon: 'triangle-alert', label: 'Atención', cls: 'bg-warning text-on-warning stripe cocina:bg-[var(--kds-attn-head)] cocina:text-[var(--kds-attn-on)]' },
  late: { icon: 'octagon-alert', label: 'Tarde', cls: 'bg-danger text-on-danger stripe cocina:bg-[var(--kds-late-head)] cocina:text-[var(--kds-late-on)]' },
  success: { icon: 'circle-check', label: 'Listo', cls: 'bg-success-bg text-success-fg' },
  warning: { icon: 'triangle-alert', label: 'Atención', cls: 'bg-warning-bg text-warning-fg' },
  danger: { icon: 'circle-alert', label: 'Error', cls: 'bg-danger-bg text-danger-fg' },
  info: { icon: 'info', label: 'Info', cls: 'bg-info-bg text-info-fg' },
  neutral: { icon: 'circle', label: '', cls: 'bg-surface-2 text-ink-muted' }
}

const def = computed(() => DEFAULTS[props.status])

const text = computed(() => {
  if (props.label) return props.label
  if (props.status === 'portions') return `Quedan ${props.count ?? 0}`
  if (props.status === 'soldout' && surface.value === 'carta') return 'Agotado hoy'
  return def.value.label
})

const iconName = computed(() => (props.icon === false ? null : props.icon || (props.status === 'neutral' ? null : def.value.icon)))
</script>

<template>
  <span
    :class="[
      'inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-bold leading-none',
      'rounded-pill cocina:rounded-xs cocina:uppercase cocina:font-black cocina:tracking-[0.06em]',
      size === 'sm' ? 'h-6 px-2 text-xs' : 'h-7 px-2.5 text-sm cocina:h-9 cocina:px-3 cocina:text-[17px]',
      status === 'portions' && 'tabular min-w-[6.5rem] justify-center cocina:min-w-0',
      status === 'soldout' && 'carta:bg-[var(--barro-900)] carta:text-[var(--crema-100)]',
      def.cls
    ]"
  >
    <Icon v-if="iconName" :name="`lucide:${iconName}`" :class="size === 'sm' ? 'size-3.5' : 'size-4 cocina:size-5'" aria-hidden="true" />
    {{ text }}
  </span>
</template>
