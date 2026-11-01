<script setup lang="ts">
const route = useRoute()
const url = `/api/public/menu/${route.params.qrToken}`
</script>

<template><ApiProbe title="Carta (QR)" :url="url" /></template>
