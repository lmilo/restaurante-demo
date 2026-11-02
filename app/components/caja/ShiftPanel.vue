<script setup lang="ts">
/** Turno abierto: desde cuándo, efectivo esperado en el cajón y acciones (entrada, salida, cerrar) */
import { useCashierState } from '~/composables/caja/useCashier'

const emit = defineEmits<{ movement: [type: 'in' | 'out']; close: [] }>()
const cashier = useCashierState()
const s = computed(() => cashier.session.value)
const clock = (iso: string) => formatClock(iso, useSession().settings.value?.timezone ?? 'America/Bogota')
</script>

<template>
  <UiCard v-if="s" padding="md" title="Turno de caja" :subtitle="`Abierto desde las ${clock(s.openedAt)}`">
    <dl class="space-y-1.5 text-[15px]">
      <div class="flex justify-between gap-3"><dt class="text-ink-muted">Base</dt><dd><UiMoney :value="s.openingFloat" /></dd></div>
      <div class="flex justify-between gap-3"><dt class="text-ink-muted">Ventas del turno</dt><dd><UiMoney :value="s.totalSales" /></dd></div>
      <div class="flex justify-between gap-3"><dt class="text-ink-muted">Efectivo esperado</dt><dd class="font-bold"><UiMoney :value="s.expectedCash" /></dd></div>
    </dl>
    <div class="mt-4 grid grid-cols-2 gap-2">
      <UiButton variant="secondary" icon="arrow-down-to-line" @click="emit('movement', 'in')">Entrada</UiButton>
      <UiButton variant="secondary" icon="arrow-up-from-line" @click="emit('movement', 'out')">Salida</UiButton>
      <UiButton variant="secondary" icon="lock" block class="col-span-2" @click="emit('close')">Cerrar turno</UiButton>
    </div>
  </UiCard>
</template>
