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

watch(open, (v) => {
  if (v) {
    amount.value = null
    reason.value = ''
  }
})

const title = computed(() => (props.type === 'in' ? 'Entrada de efectivo' : 'Salida de efectivo'))
const reasonOk = computed(() => reason.value.trim().length >= 3)
const blocker = computed(() => (!amount.value ? 'Falta el monto' : !reasonOk.value ? 'Falta el motivo' : null))

async function save() {
  if (blocker.value || !amount.value) return
  busy.value = true
  try {
    await cashier.addMovement(props.type, amount.value, reason.value.trim())
    toast.success(`${props.type === 'in' ? 'Entrada' : 'Salida'} registrada: ${formatMoney(amount.value)}`)
    open.value = false
  } catch {
    // el toast del servidor ya explica
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UiDialog v-model:open="open" :title="title" :description="type === 'in' ? 'Dinero que entra al cajón sin ser una venta (sencillo, aporte).' : 'Dinero que sale del cajón (pago a proveedor, retiro).'">
    <form class="space-y-4" @submit.prevent="save">
      <UiField label="Monto" required><UiNumberInput v-model="amount" money :step="5000" :min="1" class="w-full" @focus="selectOnFocus" /></UiField>
      <UiField label="Motivo" hint="Quedará en el arqueo" required><UiInput v-model="reason" maxlength="120" /></UiField>
      <div class="flex justify-end gap-2">
        <UiButton variant="secondary" @click="open = false">Cancelar</UiButton>
        <UiButton type="submit" :loading="busy" :disabled="!!blocker">{{ blocker ?? 'Registrar' }}</UiButton>
      </div>
    </form>
  </UiDialog>
</template>
