<script setup lang="ts">
import { createCashier, provideCashier } from '~/composables/caja/useCashier'

definePageMeta({ layout: false, roles: PAGE_ROLES.caja, module: 'cashier', title: 'Caja' })

const session = useSession()
const toast = useToast()
const cashier = createCashier()
provideCashier(cashier)

const view = ref<'cobro' | 'documentos'>('cobro')
const showAvailability = ref(false)
const showClose = ref(false)
const showMovement = ref(false)
const movementType = ref<'in' | 'out'>('in')
const posOpen = ref(false)
const posId = ref<string | null>(null)
const posChange = ref(0)
const posHeading = ref('Documento POS')

// Varios eventos seguidos (cobro = payment.created + order.closed) se agrupan en un solo refresco
let timer: ReturnType<typeof setTimeout> | undefined
let fallback: ReturnType<typeof setTimeout> | undefined
function refreshSoon() {
  clearTimeout(timer)
  timer = setTimeout(() => cashier.refreshAll(), 250)
}
const stream = useStream(['cashier', 'menu', 'waiter'], {
  persistKey: 'caja',
  onReady: () => cashier.refreshAll(),
  onEvent: (e) => {
    if (e.type === 'order.bill_reopened') cashier.noteReopened(e.orderId, e.payload.trigger)
    if (/^(order|payment|cash|table|item)\./.test(e.type)) refreshSoon()
  }
})

onMounted(async () => {
  toast.setOffset(96) // la barra fija de Cobrar no debe quedar tapada por los avisos
  await session.loadMe()
  // Si el stream tarda o falla, la pantalla igual carga
  fallback = setTimeout(() => { if (!cashier.sessionLoaded.value) cashier.refreshAll() }, 3000)
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  clearTimeout(fallback)
  toast.setOffset(16)
})

function onMovement(type: 'in' | 'out') {
  movementType.value = type
  showMovement.value = true
}
function onCharged(r: { documentId: string; change: number; total: number; label: string }) {
  posId.value = r.documentId
  posChange.value = r.change
  posHeading.value = `Cobrado · ${r.label}`
  posOpen.value = true
  view.value = 'cobro'
}
function viewDocument(id: string, number: string) {
  posId.value = id
  posChange.value = 0
  posHeading.value = `Documento ${number}`
  posOpen.value = true
}
const tabs = computed(() => [
  { value: 'cobro', label: 'Cobro', icon: 'hand-coins' },
  { value: 'documentos', label: 'Documentos', icon: 'file-text', count: cashier.shiftDocuments.value.length }
])
</script>

<template>
  <NuxtLayout name="staff" title="Caja">
    <template #actions>
      <UiButton size="sm" variant="secondary" icon="ban" @click="showAvailability = true">Agotados</UiButton>
    </template>

    <div v-if="!cashier.sessionLoaded.value" class="grid gap-4 lg:grid-cols-12" aria-busy="true" aria-label="Cargando caja">
      <UiSkeleton class="h-96 lg:col-span-4" rounded="card" />
      <UiSkeleton class="h-96 lg:col-span-8" rounded="card" />
    </div>

    <CajaShiftOpen v-else-if="!cashier.session.value" />

    <div v-else class="grid gap-4 lg:grid-cols-12 lg:items-start">
      <div class="flex min-w-0 flex-col gap-4 lg:col-span-4 lg:sticky lg:top-24 xl:col-span-3">
        <CajaOrderList />
        <CajaShiftPanel @movement="onMovement" @close="showClose = true" />
      </div>
      <div class="min-w-0 lg:col-span-8 xl:col-span-9">
        <UiTabs v-model="view" variant="underline" label="Caja" class="mb-3" :items="tabs" />
        <CajaChargePanel v-if="view === 'cobro'" @charged="onCharged" />
        <CajaDocumentList v-else @view="viewDocument" />
      </div>
    </div>

    <CajaMovementDialog v-model:open="showMovement" :type="movementType" />
    <CajaCloseDialog v-model:open="showClose" />
    <CajaPosDocument v-model:open="posOpen" :document-id="posId" :change="posChange" :heading="posHeading" />
    <UiSheet v-model:open="showAvailability" side="right" title="Agotados" description="Marca lo que se acabó o cuántas porciones quedan.">
      <SharedAvailabilityList :stream="stream" />
    </UiSheet>
  </NuxtLayout>
</template>
