<script setup lang="ts">
/** Contenedor con superficie propia (galería, modo presentación). En páginas normales la fija el layout */
const props = withDefaults(defineProps<{ surface: Surface; as?: string }>(), { as: 'div' })
provideSurface(() => props.surface)
</script>

<template>
  <component :is="as" :data-surface="surface === 'staff' ? undefined : surface" class="bg-bg text-ink">
    <slot />
  </component>
</template>
