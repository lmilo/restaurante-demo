<script setup lang="ts">
const props = defineProps<{ title: string; url: string }>()
const probe = useApiProbe(props.url)
</script>

<template>
  <main style="font-family: system-ui, sans-serif; padding: 16px; max-width: 960px">
    <h1>{{ title }}</h1>
    <p>Placeholder de la fase 1. <NuxtLink to="/login">Iniciar sesión</NuxtLink> · <NuxtLink to="/">Inicio</NuxtLink></p>
    <p><code>GET {{ url }}</code> → <strong>{{ probe.loading ? '…' : probe.status }}</strong></p>
    <pre style="background: #f4f4f4; padding: 12px; overflow: auto; max-height: 70vh">{{ probe.error || JSON.stringify(probe.data, null, 2)?.slice(0, 4000) }}</pre>
  </main>
</template>
