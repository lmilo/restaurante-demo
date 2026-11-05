<script setup lang="ts">
/** Estado del bar con texto, nunca solo color. `pending` = aún sin administrador (no activó el enlace) */
const props = defineProps<{ status: string }>()
const MAP: Record<string, { label: string; tone: string }> = {
  active: { label: 'Al día', tone: 'ok' },
  past_due: { label: 'Debe', tone: 'warn' },
  suspended: { label: 'Pausado', tone: 'bad' },
  demo: { label: 'Demo', tone: 'accent' },
  pending: { label: 'Sin activar', tone: 'neutral' }
}
const info = computed(() => MAP[props.status] ?? { label: props.status, tone: 'neutral' })
</script>

<template>
  <span class="pf-chip" :class="`pf-chip--${info.tone}`">{{ info.label }}</span>
</template>
