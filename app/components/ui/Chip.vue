<script setup lang="ts">
/**
 * Chip seleccionable (aria-pressed). Dos usos:
 * - `variant="note"` (por defecto): notas rápidas de la mesera, 44 px. Activo = talavera + check.
 *   `tone="danger"` para los chips de la caja de alergia (activo = rojo sólido).
 *   `count` > 1 muestra "2 · Sin cebolla" cuando la nota aplica a parte de la cantidad.
 * - `variant="category"`: chips de categoría (carta 40 px, mesera 44 px). Activo = barro + crema.
 *
 *   <UiChip v-model:pressed="sinCebolla">Sin cebolla</UiChip>
 *   <UiChip variant="category" :pressed="active === c.id" @click="go(c.id)">{{ c.name }}</UiChip>
 */
const props = withDefaults(
  defineProps<{
    variant?: 'note' | 'category'
    tone?: 'default' | 'danger'
    icon?: string
    count?: number
    disabled?: boolean
  }>(),
  { variant: 'note', tone: 'default' }
)

const pressed = defineModel<boolean>('pressed', { default: false })

function toggle() {
  if (props.disabled) return
  if (props.variant === 'note') pressed.value = !pressed.value
}

const classes = computed(() => {
  if (props.variant === 'category') {
    return pressed.value
      ? 'bg-[var(--barro-900)] text-[var(--crema-100)] border-[var(--barro-900)] dark:bg-ink dark:text-bg dark:border-ink'
      : 'bg-transparent text-ink border-line-strong hover:bg-surface-2'
  }
  if (props.tone === 'danger') {
    return pressed.value ? 'bg-danger text-on-danger border-danger' : 'bg-surface text-danger-fg border-danger hover:bg-danger-bg'
  }
  return pressed.value ? 'bg-action text-on-action border-action' : 'bg-surface text-ink border-line-strong hover:bg-surface-2'
})
</script>

<template>
  <button
    type="button"
    :aria-pressed="variant === 'note' ? pressed : undefined"
    :aria-current="variant === 'category' && pressed ? 'true' : undefined"
    :disabled="disabled"
    :class="[
      'inline-flex max-w-full shrink-0 select-none items-center gap-1.5 rounded-pill border-[1.5px] px-3.5 text-[15px] leading-none',
      'transition-[background-color,border-color,color] duration-(--dur-fast) ease-out',
      'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-60',
      variant === 'category' ? 'h-11 font-semibold carta:h-10' : 'min-h-11 font-bold',
      classes
    ]"
    @click="toggle"
  >
    <Icon v-if="variant === 'note' && pressed" name="lucide:check" class="size-4 shrink-0" aria-hidden="true" />
    <Icon v-else-if="icon" :name="`lucide:${icon}`" class="size-4 shrink-0" aria-hidden="true" />
    <span v-if="count && count > 1" class="tabular font-black">{{ count }} ·</span>
    <slot />
  </button>
</template>
