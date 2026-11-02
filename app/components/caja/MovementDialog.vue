<script setup lang="ts">
import { selectOnFocus } from '~/composables/caja/payment'
/** Entrada o salida de efectivo del cajón, siempre con motivo */
import { useCashierState } from '~/composables/caja/useCashier'

const props = defineProps<{ type: 'in' | 'out' }>()
const open = defineModel<boolean>('open', { default: false })
const cashier = useCashierState()
const toast = useToast()
const amount = ref<number | null>(null)
const reason = ref('')
const busy = ref(false)
/** Rechazo del servidor (p. ej. salida mayor al efectivo esperado), pegado al campo que lo causó */
const serverError = ref<string | null>(null)

watch(open, (v) => {
  if (v) {
    amount.value = null
    reason.value = ''
    serverError.value = null
  }
})
watch([amount, reason], () => (serverError.value = null))

const title = computed(() => (props.type === 'in' ? 'Entrada de efectivo' : 'Salida de efectivo'))
const reasonOk = computed(() => reason.value.trim().length >= 3)
const expected = computed(() => cashier.session.value?.expectedCash ?? null)
// Una salida no puede ser mayor que lo que hay en el cajón
const overCash = computed(() => props.type === 'out' && !!amount.value && expected.value !== null && amount.value > expected.value)
const amountError = computed(() => (overCash.value ? `No hay tanto efectivo: el esperado en caja es ${formatMoney(expected.value!)}.` : serverError.value))
const blocker = computed(() => (!amount.value ? 'Falta el monto' : overCash.value ? 'Pasa del efectivo' : !reasonOk.value ? 'Falta el motivo' : null))

async function save() {
  if (blocker.value || !amount.value) return
  busy.value = true
  try {
    await cashier.addMovement(props.type, amount.value, reason.value.trim())
    toast.success(`${props.type === 'in' ? 'Entrada' : 'Salida'} registrada: ${formatMoney(amount.value)}`)
    open.value = false
  } catch (e) {
    const err = toApiError(e)
    if (err.status === 0) toast.error(err.message)
    else serverError.value = err.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UiDialog v-model:open="open" :title="title" :description="type === 'in' ? 'Dinero que entra al cajón sin ser una venta (sencillo, aporte).' : 'Dinero que sale del cajón (pago a proveedor, retiro).'">
    <form class="space-y-4" @submit.prevent="save">
      <UiField label="Monto" :error="amountError" required><UiNumberInput v-model="amount" money :step="5000" :min="1" class="w-full" @focus="selectOnFocus" /></UiField>
      <UiField label="Motivo" hint="Quedará en el arqueo" required><UiInput v-model="reason" maxlength="200" /></UiField>
      <div class="flex justify-end gap-2">
        <UiButton variant="secondary" @click="open = false">Cancelar</UiButton>
        <UiButton type="submit" :loading="busy" :disabled="!!blocker">{{ blocker ?? 'Registrar' }}</UiButton>
      </div>
    </form>
  </UiDialog>
</template>
