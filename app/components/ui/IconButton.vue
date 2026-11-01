<script setup lang="ts">
/**
 * Botón solo con icono. `label` es obligatorio: va en aria-label y en el title.
 * Objetivo táctil 48 px (md) o 56 px (lg); sm (40) solo en escritorio.
 *
 *   <UiIconButton icon="log-out" label="Salir" @click="logout" />
 */
type Variant = 'ghost' | 'secondary' | 'primary' | 'danger'

const props = withDefaults(
  defineProps<{ icon: string; label: string; variant?: Variant; size?: 'sm' | 'md' | 'lg'; disabled?: boolean; loading?: boolean }>(),
  { variant: 'ghost', size: 'md' }
)

const variants: Record<Variant, string> = {
  ghost: 'text-ink hover:bg-surface-2',
  secondary: 'text-ink shadow-[inset_0_0_0_2px_var(--line-strong)] hover:bg-surface-2',
  primary: 'bg-action text-on-action hover:bg-action-hover',
  danger: 'text-danger-fg hover:bg-danger-bg'
}
const sizes = { sm: 'size-10', md: 'size-tap', lg: 'size-tap-primary' }
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    :title="label"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
    :class="[
      'inline-flex shrink-0 items-center justify-center rounded-control transition-[background-color,transform] duration-(--dur-fast) ease-out',
      'active:scale-[.96] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
      'disabled:cursor-not-allowed disabled:opacity-100 disabled:text-ink-muted disabled:bg-surface-2',
      variants[props.variant],
      sizes[props.size]
    ]"
  >
    <UiSpinner v-if="loading" :size="20" />
    <Icon v-else :name="`lucide:${icon}`" class="size-5" aria-hidden="true" />
  </button>
</template>
