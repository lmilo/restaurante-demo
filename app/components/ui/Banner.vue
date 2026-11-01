<script setup lang="ts">
/**
 * Aviso persistente (a diferencia del toast): recordatorio "sin recoger", turno cerrado, offline.
 * Filete izquierdo de 6 px + icono + texto. Si tiene `to` o escucha @click, todo el aviso se toca.
 *
 *   <UiBanner tone="warning" icon="timer" title="Mesa 2 lleva 25 min sin recoger"
 *             description="5 platos siguen en cocina." to="/mesera/mesa/2" />
 *   <UiBanner tone="warning" title="+2 mesas sin recoger" compact />
 */
import type { RouteLocationRaw } from 'vue-router'

const props = withDefaults(
  defineProps<{ tone?: 'warning' | 'danger' | 'info' | 'success'; icon?: string; title: string; description?: string; to?: RouteLocationRaw; compact?: boolean }>(),
  { tone: 'warning' }
)
const emit = defineEmits<{ click: [] }>()
const attrs = useAttrs()

const TONES = {
  warning: 'bg-warning-bg text-warning-fg border-warning',
  danger: 'bg-danger-bg text-danger-fg border-danger',
  info: 'bg-info-bg text-info-fg border-info',
  success: 'bg-success-bg text-success-fg border-success'
}
const ICONS = { warning: 'timer', danger: 'circle-alert', info: 'info', success: 'circle-check' }

const clickable = computed(() => !!props.to || !!attrs.onClick)
const tag = computed(() => (props.to ? resolveComponent('NuxtLink') : clickable.value ? 'button' : 'div'))
</script>

<template>
  <component
    :is="tag"
    :to="to"
    :type="tag === 'button' ? 'button' : undefined"
    :role="clickable ? undefined : 'status'"
    :class="[
      'flex w-full items-start gap-3 rounded-control border-l-[6px] text-left no-underline',
      compact ? 'min-h-11 items-center px-3 py-2' : 'px-4 py-3',
      clickable && 'transition-[filter] duration-(--dur-fast) hover:brightness-[.97] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
      TONES[tone]
    ]"
    @click="emit('click')"
  >
    <Icon :name="`lucide:${icon ?? ICONS[tone]}`" :class="['size-5 shrink-0', !compact && 'mt-0.5']" aria-hidden="true" />
    <span class="min-w-0 flex-1 text-[15px] leading-snug">
      <span class="block font-extrabold">{{ title }}</span>
      <span v-if="description" class="block">{{ description }}</span>
      <slot />
    </span>
    <Icon v-if="clickable" name="lucide:chevron-right" class="mt-0.5 size-5 shrink-0 opacity-70" aria-hidden="true" />
  </component>
</template>
