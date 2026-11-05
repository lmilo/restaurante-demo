<script setup lang="ts">
/**
 * Carta del cliente pública sin mesa (/m/<slug>), solo lectura. Pública: sin registro, sin cookies propias, sin datos personales.
 * La vista vive en CartaView; aquí solo el slug, el 404 y la marca.
 */
import { useCartaMenu } from '~/composables/carta/useCartaMenu'

definePageMeta({ layout: 'public' })
const route = useRoute()
const { menu, error, stream, ready } = useCartaMenu(() => String(route.params.slug), 'public')
await ready
// Slug inválido o carta apagada: 404 de verdad (escáneres y cachés), con la página de error de la marca
if (error.value && (error.value.statusCode === 404 || error.value.statusCode === 400)) {
  throw createError({ statusCode: 404, statusMessage: 'Carta no encontrada', fatal: true })
}
const brand = useTenantBrand()

useHead(() => ({ title: brand.name.value || 'Carta', meta: [{ name: 'robots', content: 'noindex' }] }))
</script>

<template>
  <div>
    <UiEmptyState
      v-if="error?.statusCode === 423"
      icon="pause"
      title="Esta carta no está disponible por ahora."
      description="Vuelve a intentarlo más tarde."
      class="pt-16"
    />
    <UiEmptyState
      v-else-if="error"
      icon="book-open"
      title="No encontramos esta carta."
      description="Puede que el enlace haya cambiado o que la carta no esté disponible."
      class="pt-16"
    />
    <CartaView v-else-if="menu" :menu="menu" mode="public" :stream-status="stream.status.value" />
    <div v-else class="flex flex-col gap-4 pt-6" aria-busy="true">
      <UiSkeleton class="h-9 w-40" />
      <UiSkeleton v-for="n in 4" :key="n" class="h-[104px]" />
    </div>
  </div>
</template>
