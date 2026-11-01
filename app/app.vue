<script setup lang="ts">
// La marca del tenant se carga en SSR para que el primer pintado ya tenga su nombre y colores
const brand = useTenantBrand()
await useAsyncData('tenant-brand', async () => {
  await brand.refresh()
  return true
})

useHead({
  htmlAttrs: { style: brand.style },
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
