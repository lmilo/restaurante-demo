<script setup lang="ts">
/**
 * Botón del sistema. Alto 48 px (md) o 56 px (lg, acción principal de la mesera en la zona del
 * pulgar). Texto 17/700 con verbo: "Enviar a cocina", "Cobrar $ 64.800".
 *
 *   <UiButton size="lg" block icon="send" :loading="sending" loading-text="Enviando…">Enviar a cocina</UiButton>
 *   <UiButton variant="success-outline" icon="check">Recogido</UiButton>
 *   <UiButton variant="secondary" to="/caja">Ir a caja</UiButton>
 *
 * Deshabilitado: surface-2 + ink-muted (sigue cumpliendo 4.5:1). Si algo falta, dilo en el texto
 * ("Falta el término"), no solo con el botón gris. `loading` conserva el ancho (no salta el layout).
 */
import type { RouteLocationRaw } from 'vue-router'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success' | 'success-outline'
type Size = 'sm' | 'md' | 'lg'

const props = withDefaults(
  defineProps<{
    variant?: Variant
    size?: Size
    block?: boolean
    loading?: boolean
    loadingText?: string
    disabled?: boolean
    /** Icono Lucide a la izquierda, sin prefijo ("send") */
    icon?: string
    iconRight?: string
    type?: 'button' | 'submit' | 'reset'
    to?: RouteLocationRaw
  }>(),
  { variant: 'primary', size: 'md', type: 'button', loadingText: 'Un momento…' }
)

const variants: Record<Variant, string> = {
  primary: 'bg-action text-on-action hover:bg-action-hover',
  secondary: 'bg-transparent text-ink shadow-[inset_0_0_0_2px_var(--line-strong)] hover:bg-surface-2',
  danger: 'bg-danger text-on-danger hover:bg-[color-mix(in_oklch,var(--danger),black_14%)]',
  ghost: 'bg-transparent text-action hover:bg-surface-2',
  success: 'bg-success text-on-success hover:bg-[color-mix(in_oklch,var(--success),black_14%)]',
  'success-outline': 'bg-surface text-success-fg shadow-[inset_0_0_0_2px_var(--success)] hover:bg-success-bg'
}

const sizes: Record<Size, string> = {
  // sm solo en escritorio (tablas del admin): en celular nada tocable baja de 48
  sm: 'min-h-10 px-3.5 text-[15px] gap-1.5',
  md: 'min-h-tap px-5 text-[17px] gap-2',
  lg: 'min-h-tap-primary px-6 text-[17px] gap-2'
}

const isDisabled = computed(() => props.disabled || props.loading)
const component = computed(() => (props.to && !isDisabled.value ? resolveComponent('NuxtLink') : 'button'))
</script>

<template>
  <component
    :is="component"
    :to="component === 'button' ? undefined : to"
    :type="component === 'button' ? type : undefined"
    :disabled="component === 'button' ? isDisabled : undefined"
    :aria-busy="loading || undefined"
    :class="[
      'relative inline-flex select-none items-center justify-center rounded-control font-bold leading-none no-underline',
      'transition-[background-color,box-shadow,transform] duration-(--dur-fast) ease-out',
      'active:scale-[.98] active:duration-(--dur-instant)',
      'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
      'disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-muted disabled:shadow-none disabled:active:scale-100',
      variants[variant],
      sizes[size],
      block && 'w-full'
    ]"
  >
    <!-- Las dos etiquetas ocupan la misma celda: el botón toma el ancho de la más larga y no salta -->
    <span class="grid items-center justify-items-center">
      <span :class="['col-start-1 row-start-1 inline-flex items-center gap-2', loading && 'invisible']">
        <Icon v-if="icon" :name="`lucide:${icon}`" class="size-5 shrink-0" aria-hidden="true" />
        <slot />
        <Icon v-if="iconRight" :name="`lucide:${iconRight}`" class="size-5 shrink-0" aria-hidden="true" />
      </span>
      <span v-if="loading" class="col-start-1 row-start-1 inline-flex items-center gap-2">
        <UiSpinner />
        {{ loadingText }}
      </span>
    </span>
  </component>
</template>
