<script setup lang="ts">
// La marca del tenant se carga en SSR para que el primer pintado ya tenga su nombre y colores
const brand = useTenantBrand()
// /plataforma es del proveedor (Otra Ronda): no resuelve ni pinta la marca de ningún bar
const route = useRoute()
const isProvider = computed(() => route.path === '/plataforma' || route.path.startsWith('/plataforma/'))
if (!isProvider.value) {
  await useAsyncData('tenant-brand', async () => {
    await brand.refresh()
    return true
  })
}

useHead({
  htmlAttrs: { style: computed(() => (isProvider.value ? undefined : brand.style.value)) },
  titleTemplate: (title) => {
    const name = brand.name.value || 'Restaurante'
    return title ? `${title} · ${name}` : name
  }
})
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <UiToaster />
</template>
