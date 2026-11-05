<script setup lang="ts">
/**
 * Logo del tenant (settings.brand.logoUrl). Nunca escribas el nombre o el logo a mano: salen de
 * useTenantBrand(). Sin logo cargado, muestra un monograma con el color de marca + el nombre.
 *
 *   <UiBrandLogo class="h-8" />            // alto por clase; el ancho sigue la proporción
 *   <UiBrandLogo variant="name" />        // solo el nombre: es el wordmark, en la fuente script del par del bar
 */
withDefaults(defineProps<{ variant?: 'logo' | 'name' }>(), { variant: 'logo' })
const brand = useTenantBrand()
const initial = computed(() => firstGrapheme(brand.name.value).toUpperCase() || '·')
</script>

<template>
  <img
    v-if="variant === 'logo' && brand.logoUrl.value"
    :src="brand.logoUrl.value"
    :alt="brand.name.value"
    class="block h-8 w-auto max-w-full"
    decoding="async"
  />
  <span v-else class="inline-flex items-center gap-2.5">
    <span
      v-if="variant === 'logo'"
      class="inline-flex size-8 shrink-0 items-center justify-center rounded-pill bg-brand font-display fw-display text-lg leading-none text-on-brand"
      aria-hidden="true"
    >{{ initial }}</span>
    <span class="font-script fw-script text-2xl leading-none text-ink">{{ brand.name.value }}</span>
  </span>
</template>
