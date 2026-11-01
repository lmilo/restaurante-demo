<script setup lang="ts">
// La raíz manda a cada quien a su pantalla; sin sesión, al login
const { user } = useUserSession()
await navigateTo(homeFor(user.value?.role), { replace: true })
</script>

<template><div /></template>
