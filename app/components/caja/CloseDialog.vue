<script setup lang="ts">
import { selectOnFocus } from '~/composables/caja/payment'
/**
 * Cierre con arqueo: esperado (base + efectivo + propinas en efectivo + entradas − salidas),
 * contado y diferencia. Si no cuadra, el motivo es obligatorio.
 */
import { METHOD_LABEL } from '~/composables/caja/payment'
import { useCashierState } from '~/composables/caja/useCashier'
import type { PaymentMethod } from '~~/shared/types'

const open = defineModel<boolean>('open', { default: false })
const cashier = useCashierState()
const toast = useToast()
const s = computed(() => cashier.session.value)
const counted = ref<number | null>(null)
const notes = ref('')
const busy = ref(false)

watch(open, (v) => {
  if (v) {
    counted.value = null
    notes.value = ''
  }
})

const difference = computed(() => (s.value && counted.value !== null ? counted.value - s.value.expectedCash : null))
const needsNote = computed(() => difference.value !== null && difference.value !== 0)
const blocker = computed(() => {
  if (counted.value === null) return 'Falta el efectivo contado'
  if (needsNote.value && notes.value.trim().length < 3) return 'Falta el motivo de la diferencia'
  return null
})
const methods = computed(() => (s.value ? (Object.entries(s.value.byMethod) as [PaymentMethod, { count: number; amount: number; tips: number }][]) : []))
const openOrders = computed(() => cashier.orders.value.length)

async function confirm() {
  if (blocker.value || counted.value === null) return
  busy.value = true
  try {
    const r = await cashier.closeShift(counted.value, notes.value.trim() || undefined)
    open.value = false
    toast.success(r.difference ? `Turno cerrado con diferencia de ${formatMoney(r.difference)}` : 'Turno cerrado. La caja cuadra.')
  } catch {
    // el toast del servidor ya explica
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UiDialog v-model:open="open" size="lg" title="Cerrar turno" description="Cuenta el efectivo del cajón y compáralo con lo que debería haber.">
    <div v-if="s" class="space-y-5">
      <UiBanner v-if="openOrders" tone="warning" icon="receipt" compact :title="`Hay ${openOrders} ${openOrders === 1 ? 'cuenta abierta' : 'cuentas abiertas'}`" description="Puedes cerrar el turno, pero no podrás cobrarlas hasta abrir otro." />

      <div class="grid gap-5 md:grid-cols-2">
        <section aria-labelledby="arq-efectivo">
          <h3 id="arq-efectivo" class="caps mb-2 text-ink-muted">Efectivo del cajón</h3>
          <dl class="space-y-1.5 text-[15px]">
            <div class="flex justify-between"><dt>Base</dt><dd><UiMoney :value="s.openingFloat" /></dd></div>
            <div class="flex justify-between"><dt>Ventas en efectivo</dt><dd><UiMoney :value="s.cashSales" /></dd></div>
            <div class="flex justify-between"><dt>Propinas en efectivo</dt><dd><UiMoney :value="s.cashTips" /></dd></div>
            <div class="flex justify-between"><dt>Entradas</dt><dd><UiMoney :value="s.cashIn" /></dd></div>
            <div class="flex justify-between"><dt>Salidas</dt><dd>-<UiMoney :value="s.cashOut" /></dd></div>
            <div class="flex justify-between border-t border-line pt-2 text-lg font-extrabold"><dt>Esperado</dt><dd><UiMoney :value="s.expectedCash" /></dd></div>
          </dl>
        </section>
        <section aria-labelledby="arq-medios">
          <h3 id="arq-medios" class="caps mb-2 text-ink-muted">Ventas por medio</h3>
          <table class="w-full text-[15px]">
            <thead class="text-left text-xs text-ink-muted"><tr><th class="pb-1 font-semibold">Medio</th><th class="pb-1 text-right font-semibold">Ventas</th><th class="pb-1 text-right font-semibold">Propinas</th></tr></thead>
            <tbody>
              <tr v-for="[m, v] in methods" :key="m" class="border-t border-line">
                <td class="py-1.5">{{ METHOD_LABEL[m] }} <span class="text-xs text-ink-muted">({{ v.count }})</span></td>
                <td class="py-1.5 text-right"><UiMoney :value="v.amount" /></td>
                <td class="py-1.5 text-right"><UiMoney :value="v.tips" /></td>
              </tr>
            </tbody>
            <tfoot><tr class="border-t-2 border-line-strong font-bold"><td class="py-1.5">Total</td><td class="py-1.5 text-right"><UiMoney :value="s.totalSales" /></td><td class="py-1.5 text-right"><UiMoney :value="s.totalTips" /></td></tr></tfoot>
          </table>
        </section>
      </div>

      <section class="rounded-card border border-line bg-surface-2 p-4">
        <div class="grid items-end gap-4 md:grid-cols-[1fr_auto]">
          <UiField label="Efectivo contado" hint="Cuenta billetes y monedas del cajón" required>
            <UiNumberInput v-model="counted" money :step="1000" :min="0" class="w-full" @focus="selectOnFocus" />
          </UiField>
          <div class="min-w-48 text-right" aria-live="polite">
            <p class="caps text-ink-muted">Diferencia</p>
            <p
              class="text-3xl font-black leading-tight"
              :class="difference === null ? 'text-ink-muted' : difference === 0 ? 'text-success-fg' : 'text-danger-fg'"
              data-testid="arqueo-diferencia"
            >
              <UiMoney v-if="difference !== null" :value="difference" signed />
              <span v-else>—</span>
            </p>
            <p v-if="difference !== null" class="text-sm font-bold" :class="difference === 0 ? 'text-success-fg' : 'text-danger-fg'">
              <Icon :name="difference === 0 ? 'lucide:circle-check' : 'lucide:triangle-alert'" class="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
              {{ difference === 0 ? 'La caja cuadra' : difference < 0 ? 'Faltante' : 'Sobrante' }}
            </p>
          </div>
        </div>
        <UiField v-if="needsNote" class="mt-4" label="Motivo de la diferencia" required :error="notes.trim().length < 3 ? 'Explica por qué no cuadra' : undefined">
          <UiTextarea v-model="notes" :rows="2" :maxlength="200" />
        </UiField>
        <UiField v-else class="mt-4" label="Notas del cierre (opcional)"><UiTextarea v-model="notes" :rows="2" :maxlength="200" /></UiField>
      </section>
    </div>
    <template #footer="{ close }">
      <UiButton variant="secondary" @click="close">Cancelar</UiButton>
      <UiButton :variant="needsNote ? 'danger' : 'primary'" icon="lock" :loading="busy" loading-text="Cerrando" :disabled="!!blocker" @click="confirm">{{ blocker ?? 'Cerrar turno' }}</UiButton>
    </template>
  </UiDialog>
</template>
