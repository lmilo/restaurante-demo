<script setup lang="ts">
// La marca del tenant se carga en SSR para que el primer pintado ya tenga su nombre y colores
const brand = useTenantBrand()
// /plataforma (proveedor), la landing (/) y /activar/<token> son de Otra Ronda: no resuelven ni pintan la marca de ningún bar.
// En / quien tiene sesión o equipo se redirige antes de pintar (app/pages/index.vue) y la siguiente petición sí la carga.
const route = useRoute()
const isProvider = computed(() => route.path === '/' || route.path === '/plataforma' || route.path.startsWith('/plataforma/') || route.path.startsWith('/activar/'))
if (!isProvider.value) {
  await useAsyncData('tenant-brand', async () => {
    await brand.refresh(typeof route.query.tenant === 'string' && route.query.tenant ? route.query.tenant : undefined)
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
