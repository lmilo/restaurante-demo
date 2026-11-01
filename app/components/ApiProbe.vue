<script setup lang="ts">
/**
 * Placeholder de las pantallas por rol mientras se construyen (fases 2–3): confirma que la API
 * responde con la sesión actual. Cada agente reemplaza su página entera; no lo reutilices.
 */
const props = defineProps<{ title: string; url: string }>()
const probe = useApiProbe(props.url)
</script>

<template>
  <div class="mx-auto flex max-w-3xl flex-col gap-4 py-6">
    <UiEmptyState icon="hammer" :title="`${title}: pantalla en construcción`" description="La API ya responde; esta vista llega en la siguiente fase." />
    <UiCard :title="`GET ${url}`" padding="md">
      <template #actions>
        <UiSkeleton v-if="probe.loading" class="h-7 w-14" />
        <UiStatusBadge v-else :status="probe.status >= 200 && probe.status < 300 ? 'success' : 'danger'" :label="String(probe.status || 'sin respuesta')" />
      </template>
      <pre class="max-h-[50vh] overflow-auto rounded-control bg-surface-2 p-3 font-mono text-xs leading-relaxed text-ink-muted">{{ probe.error || JSON.stringify(probe.data, null, 2)?.slice(0, 3000) }}</pre>
    </UiCard>
  </div>
</template>
