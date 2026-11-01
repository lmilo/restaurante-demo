<script setup lang="ts">
/**
 * Tarjeta: superficie con borde y sombra suave (sin sombra en oscuro ni en cocina).
 * Padding 16 px en celular, 20 px desde tablet. Título opcional con acciones a la derecha.
 *
 *   <UiCard title="Turno de caja" subtitle="Abierto 11:02">
 *     <template #actions><UiButton size="sm" variant="secondary">Cerrar turno</UiButton></template>
 *     …
 *   </UiCard>
 */
withDefaults(
  defineProps<{ as?: string; title?: string; subtitle?: string; padding?: 'none' | 'sm' | 'md'; interactive?: boolean }>(),
  { as: 'section', padding: 'md' }
)
</script>

<template>
  <component
    :is="as"
    :class="[
      'rounded-card border border-line bg-surface text-ink shadow-sm dark:shadow-none cocina:shadow-none',
      padding === 'md' && 'p-4 md:p-5',
      padding === 'sm' && 'p-3',
      interactive && 'transition-[box-shadow,transform] duration-(--dur-fast) ease-out hover:shadow-md active:scale-[.99]'
    ]"
  >
    <header v-if="title || $slots.actions" class="mb-3 flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h2 v-if="title" class="text-lg font-extrabold leading-tight">{{ title }}</h2>
        <p v-if="subtitle" class="mt-0.5 text-sm text-ink-muted">{{ subtitle }}</p>
      </div>
      <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2"><slot name="actions" /></div>
    </header>
    <slot />
  </component>
</template>
