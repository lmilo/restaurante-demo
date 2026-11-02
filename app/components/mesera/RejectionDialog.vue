<script setup lang="ts">
/** Aviso de plato agotado cuando el servidor rechaza un envío (rejected_sold_out). */
import type { Rejection } from '~/composables/mesera/useOutbox'

const props = defineProps<{ rejection: Rejection | null }>()
const emit = defineEmits<{ change: [r: Rejection]; dismiss: [key: string] }>()

const open = computed({
  get: () => !!props.rejection,
  set: (v: boolean) => {
    if (!v && props.rejection) emit('dismiss', props.rejection.key)
  }
})
const names = computed(() => [...new Set(props.rejection?.items.map((i) => i.name))].join(', '))
const many = computed(() => (props.rejection?.items.length ?? 0) > 1)
</script>

<template>
  <UiDialog
    v-model:open="open"
    :title="many ? 'Se agotaron varios platos' : 'Se agotó un plato'"
    :description="rejection ? `${rejection.label === 'Para llevar' ? 'Para llevar' : 'Mesa ' + rejection.label}: ${names} no ${many ? 'salieron' : 'salió'} a cocina. Lo demás del pedido sí.` : ''"
  >
    <template #footer="{ close }">
      <div class="flex gap-2">
        <UiButton variant="secondary" class="flex-1" @click="close">Entendido</UiButton>
        <UiButton class="flex-1" icon="replace" @click="rejection && emit('change', rejection)">Cambiar plato</UiButton>
      </div>
    </template>
  </UiDialog>
</template>
