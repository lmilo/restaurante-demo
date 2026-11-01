<script setup lang="ts">
/**
 * Bloque de carga. Con `lines` dibuja un párrafo. Con reduced-motion queda quieto.
 *
 *   <UiSkeleton class="h-9 w-40" />          // KPI
 *   <UiSkeleton :lines="3" />
 */
withDefaults(defineProps<{ lines?: number; rounded?: 'control' | 'card' | 'pill' }>(), { rounded: 'control' })
const base =
  'block bg-[linear-gradient(90deg,var(--surface-2)_0%,color-mix(in_oklch,var(--surface-2),var(--surface)_60%)_50%,var(--surface-2)_100%)] bg-[length:200%_100%] animate-[skeleton_1.4s_ease-in-out_infinite]'
</script>

<template>
  <span v-if="lines" class="flex flex-col gap-2" aria-hidden="true">
    <span v-for="n in lines" :key="n" :class="[base, 'h-4 rounded-xs', n === lines && lines > 1 && 'w-3/5']" />
  </span>
  <span v-else :class="[base, rounded === 'card' ? 'rounded-card' : rounded === 'pill' ? 'rounded-pill' : 'rounded-control']" aria-hidden="true" />
</template>
