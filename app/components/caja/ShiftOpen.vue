<script setup lang="ts">
import { selectOnFocus } from '~/composables/caja/payment'
/** Sin turno abierto: abrir con la base del cajón. Si acaba de cerrarse uno, muestra su resumen */
import { useCashierState } from '~/composables/caja/useCashier'

const cashier = useCashierState()
const floatAmount = ref<number | null>(200000)
const busy = ref(false)
const closed = computed(() => cashier.lastClosed.value)

async function open() {
  if (floatAmount.value === null) return
  busy.value = true
  try {
    await cashier.openShift(floatAmount.value)
  } catch {
    // useApi ya mostró el motivo (p. ej. otro cajero abrió el turno); recarga para reflejarlo
    await cashier.loadSession()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="mx-auto grid max-w-3xl gap-4 md:grid-cols-2">
    <UiCard title="Abrir turno" subtitle="Cuenta el efectivo del cajón antes de empezar a cobrar.">
      <form class="space-y-4" @submit.prevent="open">
        <UiField label="Base en efectivo" hint="Pesos, sin decimales" required>
          <UiNumberInput v-model="floatAmount" money :step="10000" :min="0" class="w-full" @focus="selectOnFocus" />
        </UiField>
        <UiButton type="submit" size="lg" block :loading="busy" loading-text="Abriendo" :disabled="floatAmount === null" icon="lock-open">
          {{ floatAmount === null ? 'Falta la base' : `Abrir con ${formatMoney(floatAmount)}` }}
        </UiButton>
      </form>
    </UiCard>

    <UiCard v-if="closed" title="Último turno cerrado" :subtitle="`Cerrado ${formatClock(closed.closedAt!, useSession().settings.value?.timezone ?? 'America/Bogota')}`">
      <dl class="space-y-1.5 text-[15px]">
        <div class="flex justify-between"><dt class="text-ink-muted">Efectivo esperado</dt><dd><UiMoney :value="closed.expectedCash" /></dd></div>
        <div class="flex justify-between"><dt class="text-ink-muted">Efectivo contado</dt><dd><UiMoney :value="closed.countedCash" /></dd></div>
        <div class="flex justify-between border-t border-line pt-2 font-bold" :class="closed.difference ? 'text-danger-fg' : 'text-success-fg'">
          <dt>Diferencia</dt><dd><UiMoney :value="closed.difference" signed /></dd>
        </div>
        <div class="flex justify-between"><dt class="text-ink-muted">Ventas</dt><dd><UiMoney :value="closed.totalSales" /></dd></div>
        <div class="flex justify-between"><dt class="text-ink-muted">Propinas</dt><dd><UiMoney :value="closed.totalTips" /></dd></div>
      </dl>
    </UiCard>
    <UiEmptyState v-else icon="lock" title="Caja cerrada" description="Abre el turno para cobrar las cuentas." />
  </div>
</template>
