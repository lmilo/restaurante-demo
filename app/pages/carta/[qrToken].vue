<script setup lang="ts">
/**
 * Carta del cliente (QR de mesa). Pública: sin registro, sin cookies propias, sin datos personales.
 * La vista vive en CartaView; aquí solo el token, el 404 y la marca.
 */
import { useCartaMenu } from '~/composables/carta/useCartaMenu'

definePageMeta({ layout: 'public' })
const route = useRoute()
const { menu, error, stream, ready } = useCartaMenu(() => String(route.params.qrToken))
await ready
// QR inválido o mesa retirada: 404 de verdad (escáneres y cachés), con la página de error de la marca
if (error.value && (error.value.statusCode === 404 || error.value.statusCode === 400)) {
  throw createError({ statusCode: 404, statusMessage: 'Mesa no encontrada', fatal: true })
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
      icon="qr-code"
      title="No encontramos esta mesa."
      description="Puede que el código haya cambiado. Pídele ayuda a tu mesera."
      class="pt-16"
    />
    <CartaView v-else-if="menu" :menu="menu" mode="table" :token="String(route.params.qrToken)" :stream-status="stream.status.value" />
    <div v-else class="flex flex-col gap-4 pt-6" aria-busy="true">
      <UiSkeleton class="h-9 w-40" />
      <UiSkeleton v-for="n in 4" :key="n" class="h-[104px]" />
    </div>
  </div>
</template>
