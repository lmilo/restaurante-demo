<script setup lang="ts">
/** Confirmación antes de retirar algo de la carta, las mesas o el equipo (nada se borra: se desactiva) */
defineProps<{ title: string; description: string; confirmLabel?: string; loading?: boolean }>()
const open = defineModel<boolean>('open', { default: false })
defineEmits<{ confirm: [] }>()
</script>

<template>
  <UiDialog v-model:open="open" :title="title" :description="description">
    <template #footer="{ close }">
      <UiButton variant="secondary" @click="close">Cancelar</UiButton>
      <UiButton variant="danger" :loading="loading" loading-text="Desactivando…" @click="$emit('confirm')">{{ confirmLabel ?? 'Desactivar' }}</UiButton>
    </template>
  </UiDialog>
</template>
