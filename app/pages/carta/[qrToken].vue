<script setup lang="ts">
definePageMeta({ layout: 'public' })
const route = useRoute()
const url = `/api/public/menu/${route.params.qrToken}`
</script>

<template><ApiProbe title="Carta (QR)" :url="url" /></template>
