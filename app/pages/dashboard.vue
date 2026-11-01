<script setup lang="ts">
definePageMeta({ layout: 'staff', roles: PAGE_ROLES.dashboard, title: 'Hoy' })
</script>

<template><ApiProbe title="Dashboard" url="/api/dashboard/today" /></template>
