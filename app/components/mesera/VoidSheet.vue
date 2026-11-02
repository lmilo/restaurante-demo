<script setup lang="ts">
/** Anular un plato con motivo (3–200 caracteres). Anula sin borrar: queda en el historial. */
import type { OrderItemView, OrderView } from '~~/shared/types/api'
import { useMeseraContext } from '~/composables/mesera/useMesera'

const props = defineProps<{ item: OrderItemView | null; orderId: string }>()
const mesera = useMeseraContext()
const emit = defineEmits<{ 'update:item': [i: OrderItemView | null]; voided: [o: OrderView] }>()

const REASONS = ['Cliente cambió de opinión', 'Error al tomar el pedido', 'Plato mal preparado', 'Se demoró demasiado']
const open = computed({ get: () => !!props.item, set: (v: boolean) => !v && emit('update:item', null) })
const reason = ref('')
const sending = ref(false)
watch(() => props.item, () => (reason.value = ''))

async function voidReq(itemId: string, text: string) {
  const r = await mesera.api(`/api/orders/${props.orderId}/items/${itemId}/void`, { method: 'POST', body: { reason: text } })
  return r
}
async function submit() {
  if (!props.item || reason.value.trim().length < 3) return
  sending.value = true
  try {
    const order = await voidReq(props.item.id, reason.value.trim())
    emit('voided', order)
    mesera.toast.show({ title: `Anulado: ${props.item.qty} ${props.item.name}` })
    emit('update:item', null)
  } catch {
    // el toast del error ya salió
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <UiSheet v-model:open="open" :title="item ? `Anular ${item.qty} ${item.name}` : 'Anular'" description="Cocina lo verá fuera de la pantalla. Queda registrado con tu nombre.">
    <div class="flex flex-col gap-4 pb-2">
      <div class="flex flex-wrap gap-2">
        <UiChip v-for="r in REASONS" :key="r" :pressed="reason === r" @update:pressed="reason = $event ? r : ''">{{ r }}</UiChip>
      </div>
      <UiField label="Motivo" hint="Al menos 3 letras.">
        <UiInput v-model="reason" maxlength="200" placeholder="¿Por qué se anula?" />
      </UiField>
    </div>
    <template #footer>
      <UiButton block size="lg" variant="danger" icon="ban" :loading="sending" loading-text="Anulando…" :disabled="reason.trim().length < 3" @click="submit">
        {{ reason.trim().length < 3 ? 'Falta el motivo' : 'Anular plato' }}
      </UiButton>
    </template>
  </UiSheet>
</template>
