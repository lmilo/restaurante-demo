<script setup lang="ts">
import type { OpenOrderSummary, TableView } from '~~/shared/types/api'
import { useCart, type CartLine, type MenuProduct } from '~/composables/mesera/useCart'
import { useMesera } from '~/composables/mesera/useMesera'
import { useResolved } from '~/composables/mesera/useResolved'
import { useOutbox, type OutboxCommand, type Rejection } from '~/composables/mesera/useOutbox'
import type { Target } from '~/components/mesera/OrderDetail.vue'

definePageMeta({ layout: false, roles: PAGE_ROLES.mesera, title: 'Mesas' })

const toast = useToast()
const outbox = useOutbox()
const resolved = useResolved()
const mesera = useMesera(() => void outbox.flush())
const { api } = mesera
const { toApiError } = useApi()

type View = 'map' | 'detail' | 'menu'
const view = ref<View>('map')
const target = ref<Target | null>(null)
const maxSeats = ref(6)
const seat = ref('')
const replaceName = ref<string | null>(null)
const showConfirm = ref(false)
const sending = ref(false)
const availabilityOpen = ref(false)
const pendingOpen = ref(false)
const productOpen = ref(false)
const product = ref<MenuProduct | null>(null)
const holdProduct = ref<MenuProduct | null>(null)
const pendingGuests = ref<number | null>(null)

// Una orden que aún no existe en el servidor conserva su id mientras la mesera está en la pantalla
const draftIds = new Map<string, string>()

const cart = useCart(() => target.value?.tableId ?? target.value?.orderId ?? 'none')

// ── cola offline ─────────────────────────────────────────────────────
onMounted(async () => {
  await outbox.load()
  void outbox.flush()
  window.addEventListener('online', onOnline)
  const t = setInterval(() => outbox.pending.value.length && void outbox.flush(), 8000)
  onBeforeUnmount(() => {
    clearInterval(t)
    window.removeEventListener('online', onOnline)
  })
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

// ── navegación ───────────────────────────────────────────────────────
function resolveTable(t: TableView) {
  return t.parentTableId ? (mesera.floorTables.value.find((x) => x.id === t.parentTableId) ?? t) : t
}
function selectTable(clicked: TableView) {
  const t = resolveTable(clicked)
  const queued = outbox.commands.value.find((c) => c.tableId === t.id)
  if (!draftIds.has(t.id)) draftIds.set(t.id, uuidv7())
  target.value = {
    tableId: t.id,
    orderId: t.order?.id ?? queued?.orderId ?? draftIds.get(t.id)!,
    exists: !!t.order,
    channel: 'mesa',
    label: t.label
  }
  maxSeats.value = t.seats
  seat.value = ''
  view.value = 'detail'
}
function selectTakeaway(o: OpenOrderSummary) {
  target.value = { tableId: null, orderId: o.id, exists: true, channel: 'llevar', label: 'Para llevar' }
  seat.value = ''
  view.value = 'detail'
}
function newTakeaway() {
  target.value = { tableId: null, orderId: uuidv7(), exists: false, channel: 'llevar', label: 'Para llevar' }
  seat.value = ''
  view.value = 'detail'
}
function openOverdue(o: { orderId: string; tableId: string | null }) {
  const t = o.tableId ? mesera.floorTables.value.find((x) => x.id === o.tableId) : null
  if (t) return selectTable(t)
  const k = mesera.takeaways.value.find((x) => x.id === o.orderId)
  if (k) selectTakeaway(k)
}
function backToMap() {
  view.value = 'map'
  target.value = null
  replaceName.value = null
  void mesera.loadTables().catch(() => {})
}

async function createOrderReq(t: Target, guests: number | null) {
  const r = await api('/api/orders', {
    method: 'POST',
    body: { id: t.orderId, channel: t.channel, ...(t.tableId ? { tableId: t.tableId } : {}), ...(guests ? { guests } : {}) },
    toast: false
  })
  return r
}

/** Abre la mesa si hace falta; sin conexión sigue: el comando de envío la crea con el mismo id */
async function onTake(opts: { guests?: number | null; replace?: string }) {
  const t = target.value
  if (!t) return
  replaceName.value = opts.replace ?? null
  pendingGuests.value = opts.guests ?? null
  if (!t.exists && !queuedForTarget.value.length) {
    try {
      await createOrderReq(t, opts.guests ?? null)
      t.exists = true
    } catch (e) {
      const err = toApiError(e)
      if (err.code === 'table_occupied' && typeof err.data.orderId === 'string') {
        t.orderId = err.data.orderId
        t.exists = true
      } else if (err.offline || err.status >= 500) {
        toast.warning('Sin conexión. Toma el pedido: se envía solo al volver el internet.', { icon: 'wifi-off' })
      } else {
        toast.error(err.message)
        return
      }
    }
  }
  view.value = 'menu'
}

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

async function soldOutReq(id: string, soldOut: boolean) {
  if (soldOut) {
    const r = await api(`/api/products/${id}/sold-out`, { method: 'POST' })
    return r
  }
  const r = await api(`/api/products/${id}/restock`, { method: 'POST', body: {} })
  return r
}
async function toggleSoldOut(p: MenuProduct) {
  holdProduct.value = null
  const to = p.available
  await soldOutReq(p.id, to)
  toast.show({
    title: to ? `${p.name} agotado` : `${p.name} disponible otra vez`,
    action: { label: 'Deshacer', onClick: async () => void (await soldOutReq(p.id, !to)) }
  })
}

function buildCommand(t: Target): OutboxCommand {
  const lines = cart.lines.value
  const names: Record<string, string> = {}
  for (const l of lines) names[l.id] = l.name
  return {
    id: uuidv7(),
    orderId: t.orderId,
    channel: t.channel,
    tableId: t.tableId,
    label: t.label,
    guests: pendingGuests.value,
    note: cart.note.value.trim() || null,
    items: lines.map((l) => ({
      id: l.id,
      productId: l.productId,
      qty: l.qty,
      seat: l.seat,
      course: l.course,
      modifierIds: l.modifiers.map((m) => m.id),
      quickNoteIds: l.quickNotes.map((q) => q.id),
      ...(l.notes ? { notes: l.notes } : {}),
      ...(l.allergyNote ? { allergyNote: l.allergyNote } : {})
    })),
    holdCourses: lines.some((l) => l.course === 2) ? [2] : [],
    names,
    createdAt: Date.now(),
    status: 'pending',
    attempts: 0
  }
}

async function send() {
  const t = target.value
  if (!t || !cart.lines.value.length || sending.value) return
  sending.value = true
  try {
    const cmd = buildCommand(t)
    await outbox.enqueue(cmd)
    cart.clear()
    await outbox.flush()
    const left = outbox.commands.value.find((c) => c.id === cmd.id)
    showConfirm.value = false
    const rejected = outbox.rejections.value.some((r) => r.key === cmd.id)
    if (left?.status === 'failed') {
      toast.error(left.error ?? 'No se pudo enviar el pedido.')
      pendingOpen.value = true
    } else if (left) {
      toast.warning('Guardado. Se envía solo al volver la conexión', { icon: 'wifi-off' })
    } else if (!rejected) {
      // Si algo se agotó, el diálogo de rechazo explica qué hacer; no se celebra el envío
      resolved.commit(t.orderId)
      toast.success('Enviado a cocina')
    }
    backToMap()
  } finally {
    sending.value = false
  }
}

function changeFromRejection(r: Rejection) {
  outbox.dismissRejection(r.key)
  const t = r.tableId ? mesera.floorTables.value.find((x) => x.id === r.tableId) : null
  const name = r.items[0]?.name ?? null
  if (t) {
    selectTable(t)
    void onTake({ replace: name ?? undefined })
  } else {
    target.value = { tableId: null, orderId: r.orderId, exists: true, channel: 'llevar', label: 'Para llevar' }
    void onTake({ replace: name ?? undefined })
  }
}

watch(
  [view, showConfirm],
  () => toast.setOffset(view.value === 'menu' ? 130 : 16),
  { flush: 'post' }
)
onBeforeUnmount(() => toast.setOffset(16))

const heading = computed(() => (target.value?.channel === 'llevar' ? 'Para llevar' : `Mesa ${target.value?.label ?? ''}`))
</script>

<template>
  <NuxtLayout name="staff" title="Mesas">
    <div class="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div v-if="view === 'map'" class="flex items-center justify-between gap-3">
        <h2 class="text-2xl font-extrabold">Mesas</h2>
        <UiButton variant="secondary" icon="ban" @click="availabilityOpen = true">Agotados</UiButton>
      </div>
      <UiBanner v-if="queueBanner" v-bind="queueBanner" @click="pendingOpen = true" />
      <UiBanner v-if="mesera.fromCache.value" tone="info" icon="database" title="Mostrando lo último guardado" description="No hay conexión con el servidor. Los pedidos que tomes quedan guardados." />

      <MeseraTableMap
        v-if="view === 'map'"
        :tables="mesera.floorTables.value"
        :takeaways="mesera.takeaways.value"
        :overdue="mesera.overdue.value"
        :queued-by-table="queuedByTable"
        :loading="mesera.loading.value"
        @table="selectTable"
        @takeaway="selectTakeaway"
        @new-takeaway="newTakeaway"
        @overdue="openOverdue"
      />

      <MeseraOrderDetail
        v-else-if="view === 'detail' && target"
        :key="target.orderId"
        :target="target"
        :mesera="mesera"
        :queued="queuedForTarget"
        @back="backToMap"
        @take="onTake"
      />

      <template v-else-if="view === 'menu' && target">
        <div class="sticky top-16 z-10 -mx-4 flex items-center gap-2 border-b border-line bg-bg/95 px-4 pb-3 pt-1 backdrop-blur">
          <UiIconButton icon="arrow-left" label="Volver a la mesa" @click="view = 'detail'" />
          <h2 class="min-w-0 flex-1 truncate text-2xl font-extrabold">{{ heading }}</h2>
          <div v-if="target.channel === 'mesa'" class="w-36 shrink-0"><UiSelect v-model="seat" :options="seatOptions" aria-label="Puesto activo" /></div>
        </div>
        <UiBanner v-if="replaceName" tone="info" icon="replace" :title="`Cambia ${replaceName}`" description="Elige otro plato. El agotado no salió a cocina." />
        <MeseraMenuBrowser :menu="mesera.menu.value" :in-cart="inCart" class="pb-32" @add="quickAdd" @open="openProduct" @hold="holdProduct = $event" />

        <div class="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 px-4 pt-3 backdrop-blur">
          <div class="mx-auto flex max-w-[560px] flex-col gap-2 pb-3">
            <p v-if="cart.count.value" class="flex items-baseline justify-between text-[17px] font-bold">
              <span>{{ cart.count.value }} {{ cart.count.value === 1 ? 'plato' : 'platos' }}<span v-if="cart.heldCount.value" class="font-semibold text-ink-muted"> · {{ cart.heldCount.value }} en espera</span></span>
              <UiMoney :value="cart.total.value" class="font-black" />
            </p>
            <UiButton block size="lg" icon="clipboard-check" :disabled="!cart.count.value" @click="showConfirm = true">
              {{ cart.count.value ? 'Revisar y enviar' : 'Agrega un plato' }}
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
      :is-takeaway="target.channel === 'llevar'"
      :lines="cart.lines.value"
      :total="cart.total.value"
      :sending="sending"
      @back="showConfirm = false"
      @send="send"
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

    <MeseraPendingSheet v-model:open="pendingOpen" :commands="outbox.commands.value" :syncing="outbox.syncing.value" @flush="outbox.flush()" @retry="outbox.retry" @discard="outbox.discard" />
    <MeseraRejectionDialog :rejection="rejection" @change="changeFromRejection" @dismiss="outbox.dismissRejection" />
  </NuxtLayout>
</template>
