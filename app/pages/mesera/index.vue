<script setup lang="ts">
/**
 * App de mesera (celular). La página solo compone: estado vivo en `useMesera` (compartido con
 * provide/inject), navegación por la URL en `useMeseraNavigation`, envío y cola offline en
 * `useOrderCommands` + `useOutbox`.
 */
import type { OutboxCommand } from '~/composables/mesera/useOutbox'
import { useCart, type CartLine, type MenuProduct } from '~/composables/mesera/useCart'
import { provideMesera, useMesera } from '~/composables/mesera/useMesera'
import { useMeseraNavigation } from '~/composables/mesera/useMeseraNavigation'
import { useOrderCommands } from '~/composables/mesera/useOrderCommands'
import { useOutbox } from '~/composables/mesera/useOutbox'

definePageMeta({ layout: false, roles: PAGE_ROLES.mesera, title: 'Mesas' })

const toast = useToast()
const outbox = useOutbox()
const mesera = useMesera(() => void outbox.flush())
provideMesera(mesera)
const nav = useMeseraNavigation(mesera, outbox.commands)
const { view, target, seat, maxSeats, replaceName } = nav
const cart = useCart(() => target.value?.tableId ?? target.value?.orderId ?? 'none')
const orders = useOrderCommands(mesera, nav, outbox, cart)
const { showConfirm, sending, pendingOpen } = orders

const availabilityOpen = ref(false)
const productOpen = ref(false)
const product = ref<MenuProduct | null>(null)
const holdProduct = ref<MenuProduct | null>(null)

// ── cola offline ─────────────────────────────────────────────────────
let flushTimer: ReturnType<typeof setInterval> | undefined
onMounted(async () => {
  window.addEventListener('online', onOnline)
  flushTimer = setInterval(() => outbox.pending.value.length && void outbox.flush(), 8000)
  await outbox.load()
  void outbox.flush()
})
// Registrado en el setup, no después de un await: si no, Vue no lo asocia y el intervalo queda vivo
onBeforeUnmount(() => {
  clearInterval(flushTimer)
  window.removeEventListener('online', onOnline)
})
function onOnline() {
  void outbox.flush().then(() => mesera.loadTables().catch(() => {}))
}
// Al enviarse un pedido guardado, el mapa se actualiza
watch(() => outbox.commands.value.length, () => void mesera.loadTables().catch(() => {}))

const queuedByTable = computed(() => {
  const m: Record<string, number> = {}
  for (const c of outbox.pending.value) if (c.tableId) m[c.tableId] = (m[c.tableId] ?? 0) + 1
  return m
})
const queuedForTarget = computed<OutboxCommand[]>(() =>
  outbox.commands.value.filter((c) => (target.value?.tableId ? c.tableId === target.value.tableId : c.orderId === target.value?.orderId))
)
const queueBanner = computed(() => {
  const failed = outbox.failed.value.length
  const pend = outbox.pending.value.length
  if (!failed && !pend) return null
  return failed
    ? { tone: 'danger' as const, icon: 'circle-alert', title: `${failed} ${failed === 1 ? 'pedido no se pudo enviar' : 'pedidos no se pudieron enviar'}`, description: 'Tócame para revisarlos.' }
    : { tone: 'warning' as const, icon: 'clock', title: `${pend} ${pend === 1 ? 'pedido por enviar' : 'pedidos por enviar'}`, description: 'Se envían solos cuando vuelva el internet. No los repitas.' }
})
const rejection = computed(() => outbox.rejections.value[0] ?? null)

// ── toma de pedido ───────────────────────────────────────────────────
const seatNumber = computed(() => (seat.value ? Number(seat.value) : null))
const seatOptions = computed(() => [
  { value: '', label: 'Mesa' },
  ...Array.from({ length: Math.max(maxSeats.value, 2) }, (_, i) => ({ value: String(i + 1), label: `Puesto ${i + 1}` }))
])
const inCart = computed(() => {
  const m: Record<string, number> = {}
  for (const l of cart.lines.value) m[l.productId] = (m[l.productId] ?? 0) + l.qty
  return m
})

function quickAdd(p: MenuProduct) {
  cart.add({ id: uuidv7(), productId: p.id, name: p.name, basePrice: p.price, qty: 1, seat: seatNumber.value, course: 1, modifiers: [], quickNotes: [], notes: '', allergyNote: '' })
  replaceName.value = null
}
function openProduct(p: MenuProduct) {
  product.value = p
  productOpen.value = true
}
function addLine(line: CartLine) {
  cart.add(line)
  replaceName.value = null
}
function toggleSoldOut(p: MenuProduct) {
  holdProduct.value = null
  void orders.toggleSoldOut(p)
}

watch(
  [view, showConfirm],
  () => toast.setOffset(view.value === 'menu' ? 130 : 16),
  { flush: 'post' }
)
onBeforeUnmount(() => toast.setOffset(16))

// La cuenta ya se pidió: enviar más platos la reabre (se avisa en la confirmación)
const billRequested = computed(() => {
  const t = target.value
  if (!t?.exists) return false
  if (t.tableId) {
    const row = mesera.tables.value?.tables.find((x) => x.id === t.tableId)
    const owner = row?.parentTableId ? mesera.tables.value?.tables.find((x) => x.id === row.parentTableId) : row
    return !!owner?.order?.billRequestedAt
  }
  if (t.channel === 'barra') return !!mesera.tabs.value.find((x) => x.order.id === t.orderId)?.order.billRequestedAt
  return !!mesera.takeaways.value.find((o) => o.id === t.orderId)?.billRequestedAt
})

const heading = computed(() => (target.value ? accountLabel(target.value.channel, target.value.label) : ''))

// Cuenta nueva en barra: el nombre del cliente es lo único que se pide
const tabOpen = ref(false)
const tabName = ref('')
const tabTaken = computed(() => {
  const n = foldText(tabName.value.trim())
  return !!n && mesera.tabs.value.some((t) => foldText(t.tabName) === n)
})
function openTabSheet() {
  tabName.value = ''
  tabOpen.value = true
}
function createTab() {
  const n = tabName.value.trim()
  if (!n || tabTaken.value) return
  tabOpen.value = false
  nav.newTab(n)
}

// «Otra ronda» desde el detalle: las bebidas del último envío quedan en el carrito y se confirma
function anotherRound(lines: CartLine[]) {
  for (const l of lines) cart.add(l)
  showConfirm.value = true
}
useHead({ title: () => (view.value === 'map' || !target.value ? 'Mesas' : heading.value) })
</script>

<template>
  <NuxtLayout name="staff" title="Mesas">
    <div class="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div v-if="view === 'map'" class="flex items-center justify-between gap-3">
        <h2 class="text-2xl font-extrabold sm:sr-only">Mesas</h2>
        <UiButton variant="secondary" icon="ban" class="sm:ml-auto" data-demo="availability" @click="availabilityOpen = true">Agotados</UiButton>
      </div>
      <UiBanner v-if="queueBanner" v-bind="queueBanner" @click="pendingOpen = true" />
      <UiBanner v-if="mesera.fromCache.value" tone="info" icon="database" title="Mostrando lo último guardado" description="No hay conexión con el servidor. Los pedidos que tomes quedan guardados." />

      <MeseraTableMap
        v-if="view === 'map'"
        :tables="mesera.floorTables.value"
        :takeaways="mesera.takeaways.value"
        :tabs="mesera.tabs.value"
        :overdue="mesera.overdue.value"
        :queued-by-table="queuedByTable"
        :loading="mesera.loading.value"
        @table="nav.selectTable"
        @takeaway="nav.selectTakeaway"
        @new-takeaway="nav.newTakeaway"
        @tab="nav.selectTab"
        @new-tab="openTabSheet"
        @overdue="nav.openOverdue"
      />

      <MeseraOrderDetail
        v-else-if="view === 'detail' && target"
        :key="target.orderId"
        :target="target"
        :queued="queuedForTarget"
        @back="nav.backToMap"
        @take="orders.take"
        @round="anotherRound"
      />

      <template v-else-if="view === 'menu' && target">
        <div class="sticky top-16 z-10 -mx-4 flex items-center gap-2 border-b border-line bg-bg/95 px-4 pb-3 pt-1 backdrop-blur">
          <UiIconButton icon="arrow-left" :label="nav.isNew.value ? 'Volver al mapa' : 'Volver a la mesa'" @click="nav.backFromMenu" />
          <h2 class="min-w-0 flex-1 truncate text-2xl font-extrabold">{{ heading }}</h2>
          <div v-if="target.channel === 'mesa'" class="w-36 shrink-0"><UiSelect v-model="seat" :options="seatOptions" aria-label="Puesto activo" /></div>
        </div>
        <UiBanner v-if="replaceName" tone="info" icon="replace" :title="`Cambia ${replaceName}`" description="Elige otro producto. El agotado no salió." />
        <MeseraMenuBrowser :menu="mesera.menu.value" :in-cart="inCart" class="pb-32" @add="quickAdd" @open="openProduct" @hold="holdProduct = $event" />

        <div class="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 px-4 pt-3 backdrop-blur">
          <div class="mx-auto flex max-w-[560px] flex-col gap-2 pb-3">
            <p v-if="cart.count.value" class="flex items-baseline justify-between text-[17px] font-bold">
              <span>{{ cart.count.value }} {{ cart.count.value === 1 ? 'producto' : 'productos' }}<span v-if="cart.heldCount.value" class="font-semibold text-ink-muted"> · {{ cart.heldCount.value }} en espera</span></span>
              <UiMoney :value="cart.total.value" class="font-black" />
            </p>
            <UiButton block size="lg" icon="clipboard-check" :disabled="!cart.count.value" data-demo="review-order" @click="showConfirm = true">
              {{ cart.count.value ? 'Revisar y enviar' : 'Agrega un producto' }}
            </UiButton>
          </div>
        </div>
      </template>
    </div>

    <MeseraProductSheet v-model:open="productOpen" :product="product" :default-seat="seatNumber" :max-seats="maxSeats" @submit="addLine" />

    <MeseraConfirmSend
      v-if="showConfirm && target"
      v-model:note="cart.note.value"
      :label="target.label"
      v-model:guests="orders.guests.value"
      :bill-requested="billRequested"
      :ask-guests="nav.isNew.value && target.channel === 'mesa'"
      :max-guests="maxSeats"
      :channel="target.channel"
      :lines="cart.lines.value"
      :total="cart.total.value"
      :sending="sending"
      @back="showConfirm = false"
      @send="orders.send"
      @qty="cart.setQty"
      @remove="(id) => { cart.remove(id); if (!cart.lines.value.length) showConfirm = false }"
    />

    <UiSheet v-model:open="availabilityOpen" title="Agotados" description="Marca lo que se acabó o fija las porciones.">
      <SharedAvailabilityList :stream="mesera.stream" />
    </UiSheet>

    <UiSheet :open="!!holdProduct" :title="holdProduct?.name ?? ''" @update:open="!$event && (holdProduct = null)">
      <div v-if="holdProduct" class="flex flex-col gap-2 pb-2">
        <UiButton variant="secondary" size="lg" block icon="notebook-pen" :disabled="!holdProduct.available" @click="openProduct(holdProduct); holdProduct = null">Notas</UiButton>
        <UiButton variant="secondary" size="lg" block icon="ban" @click="toggleSoldOut(holdProduct)">{{ holdProduct.available ? 'Marcar agotado' : 'Reponer' }}</UiButton>
        <UiButton variant="secondary" size="lg" block icon="hourglass" @click="holdProduct = null; availabilityOpen = true">Cambiar porciones</UiButton>
      </div>
    </UiSheet>

    <UiSheet v-model:open="tabOpen" title="Nueva cuenta en barra" description="A nombre del cliente, sin mesa. Se abre al enviar el primer pedido.">
      <form class="flex flex-col gap-3 pb-2" @submit.prevent="createTab">
        <UiField label="Nombre del cliente" :error="tabTaken ? 'Ya hay una cuenta abierta con ese nombre.' : undefined" hint="Algo que lo distinga: «Juan en la barra».">
          <UiInput v-model="tabName" maxlength="40" autocomplete="off" placeholder="Nombre o seña" data-demo="tab-name" />
        </UiField>
      </form>
      <template #footer>
        <UiButton block size="lg" icon="martini" :disabled="!tabName.trim() || tabTaken" data-demo="tab-create" @click="createTab">Abrir cuenta y pedir</UiButton>
      </template>
    </UiSheet>

    <MeseraPendingSheet v-model:open="pendingOpen" :commands="outbox.commands.value" :syncing="outbox.syncing.value" @flush="outbox.flush()" @retry="outbox.retry" @discard="outbox.discard" />
    <MeseraRejectionDialog :rejection="rejection" @change="orders.changeFromRejection" @dismiss="outbox.dismissRejection" />
  </NuxtLayout>
</template>
