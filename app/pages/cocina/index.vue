<script setup lang="ts">
import { useRememberedStation } from '~/composables/cocina/useKitchenBar'

definePageMeta({ layout: 'kitchen', roles: PAGE_ROLES.cocina })
const route = useRoute()
const station = computed(() => (typeof route.query.station === 'string' ? route.query.station : null))

// Sin estación en la URL, la TV usa la última que se eligió en este aparato (solo se lee en el cliente)
const remembered = useRememberedStation()
const ready = ref(false)
onMounted(() => {
  remembered.load()
  ready.value = true
})
const wanted = computed(() => station.value ?? remembered.slug.value)
</script>

<template><CocinaBoard v-if="ready" :station="wanted" /></template>
