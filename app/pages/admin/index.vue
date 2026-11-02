<script setup lang="ts">
definePageMeta({ layout: 'staff', roles: PAGE_ROLES.admin, title: 'Admin' })
</script>

<template><ApiProbe title="Admin" url="/api/admin/settings" /></template>
