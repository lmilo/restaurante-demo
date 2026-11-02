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

// Faltan porciones (no se agotó del todo): dice cuánto pidió y cuántas quedan para poder reducir la cantidad
const short = computed(() => (props.rejection?.items ?? []).filter((i) => i.reason === 'portions_insufficient'))
function shortLine(i: (typeof short.value)[number]) {
  const left = i.portionsLeft ?? 0
  const asked = i.qty ? `pediste ${i.qty}, ` : ''
  return `${i.name}: ${asked}${left === 1 ? 'queda 1' : `quedan ${left}`}`
}
const title = computed(() => {
  if (short.value.length && short.value.length === props.rejection?.items.length) return many.value ? 'Faltan porciones de varios platos' : 'No alcanzan las porciones'
  return many.value ? 'Se agotaron varios platos' : 'Se agotó un plato'
})
</script>

<template>
  <UiDialog
    v-model:open="open"
    :title="title"
    :description="rejection ? `${rejection.label === 'Para llevar' ? 'Para llevar' : 'Mesa ' + rejection.label}: ${names} no ${many ? 'salieron' : 'salió'} a cocina. Lo demás del pedido sí.` : ''"
  >
    <ul v-if="short.length" class="mt-3 flex flex-col gap-1 rounded-control bg-warning-bg px-3 py-2 text-[15px] font-bold text-warning-fg" role="list">
      <li v-for="i in short" :key="i.itemId">{{ shortLine(i) }}</li>
    </ul>
    <template #footer="{ close }">
      <div class="flex gap-2">
        <UiButton variant="secondary" class="flex-1" @click="close">Entendido</UiButton>
        <UiButton class="flex-1" icon="replace" @click="rejection && emit('change', rejection)">Cambiar plato</UiButton>
      </div>
    </template>
  </UiDialog>
</template>
