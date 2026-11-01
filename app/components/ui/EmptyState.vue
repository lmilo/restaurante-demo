<script setup lang="ts">
/**
 * Estado vacío con el copy de BRAND.md ("Todo tranquilo por ahora…"). En cocina (`size="kds"`)
 * es texto grande centrado sin ilustración: a 3 m solo importa saber que no hay nada.
 *
 *   <UiEmptyState icon="armchair" title="Todo tranquilo por ahora." description="Toca una mesa para abrir un pedido." />
 */
withDefaults(defineProps<{ icon?: string; title: string; description?: string; size?: 'md' | 'kds' }>(), { size: 'md' })
</script>

<template>
  <div :class="['flex flex-col items-center justify-center text-center', size === 'kds' ? 'gap-4 py-24' : 'gap-3 px-6 py-12']">
    <span v-if="icon && size === 'md'" class="inline-flex size-14 items-center justify-center rounded-pill bg-surface-2 text-ink-muted">
      <Icon :name="`lucide:${icon}`" class="size-7" aria-hidden="true" />
    </span>
    <p :class="size === 'kds' ? 'text-[44px] font-black leading-tight' : 'text-lg font-extrabold'">{{ title }}</p>
    <p v-if="description" :class="['max-w-[36ch] text-ink-muted', size === 'kds' ? 'text-kds-meta font-semibold' : 'text-[15px]']">{{ description }}</p>
    <div v-if="$slots.default" class="mt-2"><slot /></div>
  </div>
</template>
