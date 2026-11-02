<script setup lang="ts">
definePageMeta({ layout: 'kitchen', roles: PAGE_ROLES.cocina })
const route = useRoute()
const station = computed(() => (typeof route.query.station === 'string' ? route.query.station : null))
</script>

<template><CocinaBoard :station="station" /></template>
