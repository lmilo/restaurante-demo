<script setup lang="ts">
/**
 * Cortesía sobre una línea ya pedida (docs/API.md §5): la mesera o caja elige el motivo y la línea
 * pasa a $0 sin salir de barra ni de cocina. Si ya es cortesía, la hoja ofrece quitarla.
 */
import type { CompReason } from '~~/shared/types'
import { COMP_REASON_LABEL } from '~~/shared/types'
import type { OrderItemView, OrderView } from '~~/shared/types/api'

const props = defineProps<{ item: OrderItemView | null; orderId: string }>()
const emit = defineEmits<{ 'update:item': [i: OrderItemView | null]; done: [o: OrderView] }>()
const { api, toApiError } = useApi()
const toast = useToast()

const open = computed({ get: () => !!props.item, set: (v: boolean) => !v && emit('update:item', null) })
const reason = ref<CompReason | null>(null)
const note = ref('')
const busy = ref(false)
watch(() => props.item, () => {
  reason.value = null
  note.value = ''
})

const listValue = computed(() => {
  const i = props.item
  if (!i) return 0
  return i.comp ? i.comp.value : i.lineTotal
})
const blocker = computed(() => {
  if (!reason.value) return 'Elige el motivo'
  if (reason.value === 'otro' && note.value.trim().length < 3) return 'Escribe el motivo'
  return null
})

async function compReq(itemId: string) {
  const r = await api(`/api/orders/${props.orderId}/items/${itemId}/comp`, { method: 'POST', body: { reason: reason.value!, note: note.value.trim() || null }, toast: false })
  return r
}
async function uncompReq(itemId: string) {
  const r = await api(`/api/orders/${props.orderId}/items/${itemId}/comp`, { method: 'DELETE', toast: false })
  return r
}

const ERRORS: Record<string, string> = {
  item_paid: 'Esa línea ya tiene un pago asignado: no se puede regalar.',
  comp_below_paid: 'La cuenta ya tiene abonos por más de lo que quedaría.',
  item_already_comp: 'Esa línea ya es cortesía.',
  item_not_compable: 'Esa línea ya no está en la cuenta.',
  order_not_open: 'La cuenta ya se cerró.'
}

async function run(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  try {
    await fn()
    open.value = false
  } catch (e) {
    const err = toApiError(e)
    toast.error(ERRORS[err.code ?? ''] ?? err.message)
  } finally {
    busy.value = false
  }
}
function submit() {
  const i = props.item
  if (!i || blocker.value) return
  return run(async () => {
    const o = await compReq(i.id)
    emit('done', o)
    toast.success(`${i.qty} ${i.name} de cortesía · ${COMP_REASON_LABEL[reason.value!]}`)
  })
}
function remove() {
  const i = props.item
  if (!i) return
  return run(async () => {
    const r = await uncompReq(i.id)
    emit('done', r.order)
    toast.show({ title: `${i.name} vuelve a cobrarse` })
  })
}
</script>

<template>
  <UiSheet
    v-model:open="open"
    :title="item ? `${item.qty} ${item.name}` : ''"
    :description="item?.comp ? `Cortesía · ${COMP_REASON_LABEL[item.comp.reason]}${item.comp.byName ? ` · la dio ${item.comp.byName}` : ''}` : 'Se prepara igual y se cobra $ 0. Queda quién la dio y por qué.'"
  >
    <div v-if="item" class="flex flex-col gap-4 pb-2">
      <p class="flex items-baseline justify-between rounded-control bg-surface-2 px-3 py-2 text-[15px]">
        <span class="text-ink-muted">Precio de carta</span><UiMoney :value="listValue" class="font-bold" :strike="!!item.comp" />
      </p>
      <template v-if="!item.comp">
        <SharedCompPicker v-model:reason="reason" v-model:note="note" />
      </template>
      <p v-else-if="item.comp.note" class="text-[15px] text-ink-muted">«{{ item.comp.note }}»</p>
    </div>
    <template #footer>
      <UiButton v-if="item?.comp" variant="secondary" block size="lg" icon="undo-2" :loading="busy" @click="remove">Quitar cortesía y cobrarla</UiButton>
      <UiButton v-else block size="lg" icon="gift" :disabled="!!blocker" :loading="busy" data-demo="comp-confirm" @click="submit">{{ blocker ?? 'Dar de cortesía · $ 0' }}</UiButton>
    </template>
  </UiSheet>
</template>
