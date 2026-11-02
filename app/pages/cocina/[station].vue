<script setup lang="ts">
// /cocina/barra: la estación va en la ruta (nombre o id)
definePageMeta({ layout: 'kitchen', roles: PAGE_ROLES.cocina })
const route = useRoute()
const station = computed(() => String(route.params.station ?? ''))
</script>

<template><CocinaBoard :station="station" /></template>
