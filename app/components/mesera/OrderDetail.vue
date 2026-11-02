<script setup lang="ts">
/**
 * Detalle de una mesa u orden para llevar (LAYOUT.md §Recogido): lo que está en cocina con
 * "Recogido" por plato, "Recoger todo" con Deshacer, fuertes en espera, ya recogidos, pedidos
 * guardados sin conexión, y las acciones de la mesa (cuenta, mover, unir, anular plato).
 */
import type { OrderItemView, OrderView } from '~~/shared/types/api'
import type { OutboxCommand } from '~/composables/mesera/useOutbox'
import type { MeseraState } from '~/composables/mesera/useMesera'
import { useResolved } from '~/composables/mesera/useResolved'

export interface Target {
  tableId: string | null
  orderId: string
  /** La orden ya existe en el servidor */
  exists: boolean
  channel: 'mesa' | 'llevar'
  label: string
}

const props = defineProps<{ target: Target; mesera: MeseraState; queued: OutboxCommand[] }>()
const emit = defineEmits<{ back: []; take: [opts: { guests?: number | null; replace?: string }] }>()

const { api, toast } = props.mesera
const { toApiError } = useApi()
const order = ref<OrderView | null>(null)
const loading = ref(props.target.exists)
const loadError = ref(false)
const busy = ref(false)
const guests = ref<number | null>(2)
const voidItem = ref<OrderItemView | null>(null)
const moreOpen = ref(false)
const moveOpen = ref(false)
const mergeOpen = ref(false)
const billOpen = ref(false)

async function fetchOrder(id: string) {
  const r = await api(`/api/orders/${id}`, { toast: false })
  return r
}
async function load() {
  if (!props.target.exists && !order.value) return (loading.value = false)
  try {
    order.value = await fetchOrder(props.target.orderId)
    loadError.value = false
  } catch (e) {
    // 404: la orden aún no llegó al servidor (pedido guardado sin conexión)
    loadError.value = toApiError(e).status !== 404
  } finally {
    loading.value = false
  }
}
// Los toasts ("Recogido… Deshacer") flotan justo encima de la barra de acciones, sea cual sea su alto
const bar = ref<HTMLElement | null>(null)
let observer: ResizeObserver | null = null
onMounted(() => {
  void load()
  if (bar.value) {
    observer = new ResizeObserver(() => props.mesera.toast.setOffset((bar.value?.offsetHeight ?? 150) + 12))
    observer.observe(bar.value)
  }
})
onBeforeUnmount(() => {
  observer?.disconnect()
  props.mesera.toast.setOffset(16)
})
watch(() => props.mesera.lastOrderEvent.value.n, () => {
  const e = props.mesera.lastOrderEvent.value
  if (e.orderId === props.target.orderId) void load()
})
// Cuando el pedido guardado se envía, la orden aparece en el servidor
watch(() => props.queued.length, () => void load())

const items = computed(() => order.value?.items ?? [])
const inKitchen = computed(() => items.value.filter((i) => i.status === 'sent' && !i.held))
const held = computed(() => items.value.filter((i) => i.status === 'sent' && i.held))
const picked = computed(() => items.value.filter((i) => i.status === 'picked_up'))
const resolved = useResolved()
const rejected = computed(() => items.value.filter((i) => i.status === 'rejected_sold_out' && !resolved.has(i.id)))
function changeDish(i: OrderItemView) {
  resolved.stage(props.target.orderId, rejected.value.map((r) => r.id))
  emit('take', { replace: i.name })
}
const qtySum = (list: OrderItemView[]) => list.reduce((a, i) => a + i.qty, 0)
const allergyItems = computed(() => [...inKitchen.value, ...held.value, ...picked.value].filter((i) => i.allergy))
const overdue = computed(() => props.mesera.overdue.value.find((o) => o.orderId === props.target.orderId))
const childTables = computed(() => props.mesera.floorTables.value.filter((t) => t.parentTableId === props.target.tableId))
const isFree = computed(() => !props.target.exists && !order.value && !props.queued.length && !loading.value)
const queuedItems = computed(() => props.queued.flatMap((c) => c.items.map((i) => ({ cmd: c, item: i, name: c.names[i.id] ?? 'Plato' }))))

function detail(i: OrderItemView) {
  return [
    ...i.modifiers.map((m) => m.name),
    ...i.quickNotes,
    ...(i.notes ? [`"${i.notes}"`] : []),
    ...(i.seat ? [`puesto ${i.seat}`] : [])
  ].join(' · ')
}
const clock = (iso: string | null) => (iso ? formatClock(iso) : '')

// Cada llamada en su propia función con resultado en const (trampa de TS, docs/UI.md §6)
async function pickupReq(ids: string[]) {
  const r = await api(`/api/orders/${props.target.orderId}/pickup`, { method: 'POST', body: { itemIds: ids } })
  return r
}
async function unpickupReq(ids: string[]) {
  const r = await api(`/api/orders/${props.target.orderId}/unpickup`, { method: 'POST', body: { itemIds: ids } })
  return r
}
async function fireReq() {
  const r = await api(`/api/orders/${props.target.orderId}/fire`, { method: 'POST', body: { course: 2 } })
  return r
}
async function billReq() {
  const r = await api(`/api/orders/${props.target.orderId}/request-bill`, { method: 'POST' })
  return r
}
async function unmergeReq() {
  const r = await api(`/api/tables/${props.target.tableId}/unmerge`, { method: 'POST' })
  return r
}

async function guard(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  try {
    await fn()
  } catch {
    // useApi ya mostró el toast; recargamos por si el estado cambió en otra pantalla
    void load()
  } finally {
    busy.value = false
  }
}

function pickup(list: OrderItemView[], label: string) {
  return guard(async () => {
    const r = await pickupReq(list.map((i) => i.id))
    order.value = r.order
    void props.mesera.loadTables()
    const ids = r.itemIds
    toast.show({ title: `Recogido: ${label}`, action: { label: 'Deshacer', onClick: () => undo(ids) } })
  })
}
function undo(ids: string[]) {
  return guard(async () => {
    const r = await unpickupReq(ids)
    order.value = r.order
    void props.mesera.loadTables()
    toast.show({ title: 'Listo, volvió a cocina' })
  })
}
function fire() {
  return guard(async () => {
    const r = await fireReq()
    order.value = r.order
    toast.success('Fuertes pedidos a cocina')
  })
}
function requestBill() {
  billOpen.value = false
  return guard(async () => {
    const r = await billReq()
    order.value = r
    void props.mesera.loadTables()
    toast.success(`Cuenta pedida: ${props.target.label}`)
  })
}
function unmerge() {
  moreOpen.value = false
  return guard(async () => {
    await unmergeReq()
    void props.mesera.loadTables()
    toast.success('Mesas separadas')
  })
}
function onVoided(o: OrderView) {
  order.value = o
  void props.mesera.loadTables()
}
function onMoved() {
  emit('back')
  void props.mesera.loadTables()
}
const title = computed(() => (props.target.channel === 'llevar' ? `Para llevar${order.value ? ` #L-${order.value.number}` : ''}` : `Mesa ${props.target.label}`))
</script>

<template>
  <div class="flex flex-col gap-4 pb-48">
    <div class="flex items-center gap-2">
      <UiIconButton icon="arrow-left" label="Volver al mapa" @click="emit('back')" />
      <h2 class="min-w-0 flex-1 truncate text-2xl font-extrabold">{{ title }}</h2>
      <UiStatusBadge v-if="order?.billRequestedAt" status="warning" icon="receipt-text" label="Cuenta pedida" />
    </div>

    <div v-if="loading" class="flex flex-col gap-3"><UiSkeleton class="h-16" /><UiSkeleton class="h-16" /><UiSkeleton class="h-16" /></div>

    <template v-else>
      <UiBanner v-if="loadError" tone="danger" icon="wifi-off" title="No pudimos cargar la orden" description="Toca para reintentar. Si tomas un pedido, queda guardado y se envía solo." @click="load" />
      <UiBanner
        v-if="overdue"
        tone="warning"
        icon="timer"
        :title="`${overdue.label} lleva ${overdue.minutes} min sin recoger`"
        :description="`${overdue.items.length} ${overdue.items.length === 1 ? 'plato sigue' : 'platos siguen'} en cocina`"
      />
      <p v-if="order?.note" class="flex items-center gap-2 rounded-control bg-info-bg px-3 py-2 text-[15px] font-bold text-info-fg">
        <Icon name="lucide:message-square-text" class="size-4 shrink-0" aria-hidden="true" />{{ order.note }}
      </p>
      <UiAllergyBlock v-for="i in allergyItems" :key="`al-${i.id}`" :note="i.allergy?.note" :item="i.name" :seat="i.seat" />

      <!-- Mesa libre: abrir -->
      <section v-if="isFree" class="flex flex-col gap-4 rounded-card border border-line bg-surface p-4">
        <p class="text-[17px] font-bold">La mesa está libre. Ábrela para tomar el pedido.</p>
        <UiField v-if="target.channel === 'mesa'" label="Comensales" hint="Opcional. Ayuda a repartir los puestos.">
          <UiNumberInput v-model="guests" :min="1" :max="30" />
        </UiField>
      </section>

      <section v-if="queued.length" class="flex flex-col gap-2" aria-labelledby="queued-title">
        <h3 id="queued-title" class="caps flex items-center gap-2 text-sm font-extrabold text-warning-fg">
          <Icon name="lucide:clock" class="size-4" aria-hidden="true" />Por enviar · {{ queuedItems.reduce((a, q) => a + q.item.qty, 0) }}
        </h3>
        <p class="text-[15px] text-ink-muted">Guardado en este celular. Se envía solo cuando vuelva el internet. No lo repitas.</p>
        <ul class="divide-y divide-line rounded-card border-2 border-dashed border-warning bg-warning-bg/40" role="list">
          <li v-for="q in queuedItems" :key="q.item.id" class="flex items-center gap-2 px-3 py-2.5 text-[16px] font-bold">
            <Icon name="lucide:clock" class="size-4 shrink-0 text-warning-fg" aria-hidden="true" />{{ q.item.qty }} {{ q.name }}
            <span v-if="q.item.course === 2" class="text-sm font-semibold text-ink-muted">· fuerte</span>
          </li>
        </ul>
      </section>

      <section v-if="inKitchen.length" class="flex flex-col gap-2" aria-labelledby="kitchen-title">
        <div class="flex items-baseline justify-between">
          <h3 id="kitchen-title" class="caps text-sm font-extrabold text-ink-muted">En cocina · {{ qtySum(inKitchen) }}</h3>
          <span v-if="picked.length" class="text-sm font-semibold text-ink-muted">{{ qtySum(picked) }} de {{ qtySum(picked) + qtySum(inKitchen) + qtySum(held) }} recogidos</span>
        </div>
        <ul class="divide-y divide-line rounded-card border border-line bg-surface" role="list">
          <li v-for="i in inKitchen" :key="i.id" class="flex min-h-16 items-center gap-2 px-3 py-2">
            <div class="min-w-0 flex-1">
              <p class="text-[17px] font-bold leading-tight">{{ i.qty }} {{ i.name }}</p>
              <p v-if="detail(i)" class="text-sm text-ink-muted">{{ detail(i) }}</p>
              <UiStatusBadge v-if="i.allergy" status="allergy" size="sm" class="mt-1" />
            </div>
            <UiButton variant="success-outline" icon="check" class="w-28 shrink-0" :disabled="busy" @click="pickup([i], `${i.qty} ${i.name}`)">Recogido</UiButton>
            <UiIconButton icon="ban" :label="`Anular ${i.name}`" variant="danger" @click="voidItem = i" />
          </li>
        </ul>
      </section>

      <section v-if="held.length" class="flex flex-col gap-2" aria-labelledby="held-title">
        <h3 id="held-title" class="caps text-sm font-extrabold text-ink-muted">En espera · fuerte · {{ qtySum(held) }}</h3>
        <ul class="divide-y divide-dashed divide-line-strong rounded-card border border-dashed border-line-strong bg-surface" role="list">
          <li v-for="i in held" :key="i.id" class="flex min-h-14 items-center gap-2 px-3 py-2">
            <div class="min-w-0 flex-1">
              <p class="text-[17px] font-bold leading-tight">{{ i.qty }} {{ i.name }}</p>
              <p v-if="detail(i)" class="text-sm text-ink-muted">{{ detail(i) }}</p>
            </div>
            <UiStatusBadge status="held" size="sm" />
            <UiIconButton icon="ban" :label="`Anular ${i.name}`" variant="danger" @click="voidItem = i" />
          </li>
        </ul>
      </section>

      <section v-if="rejected.length" class="flex flex-col gap-2" aria-labelledby="rej-title">
        <h3 id="rej-title" class="caps text-sm font-extrabold text-danger-fg">Se agotó al enviar · {{ qtySum(rejected) }}</h3>
        <ul class="divide-y divide-line rounded-card border-2 border-danger bg-danger-bg/40" role="list">
          <li v-for="i in rejected" :key="i.id" class="flex flex-col gap-2 px-3 py-3">
            <p class="text-[17px] font-bold leading-tight"><span class="line-through decoration-2">{{ i.qty }} {{ i.name }}</span> · no salió a cocina</p>
            <div class="flex gap-2">
              <UiButton variant="secondary" icon="replace" class="flex-1" @click="changeDish(i)">Cambiar plato</UiButton>
              <UiButton variant="ghost" @click="resolved.add([i.id])">Ya lo resolví</UiButton>
            </div>
          </li>
        </ul>
      </section>

      <section v-if="picked.length" class="flex flex-col gap-2" aria-labelledby="picked-title">
        <h3 id="picked-title" class="caps text-sm font-extrabold text-ink-muted">Ya recogidos</h3>
        <ul class="divide-y divide-dashed divide-line rounded-card border border-dashed border-line opacity-80" role="list">
          <li v-for="i in picked" :key="i.id" class="flex items-center justify-between gap-2 px-3 py-2.5 text-[16px]">
            <span class="min-w-0 truncate font-semibold">{{ i.qty }} {{ i.name }}</span>
            <span class="tabular text-sm text-ink-muted">{{ clock(i.pickedUpAt) }}</span>
          </li>
        </ul>
      </section>

      <UiEmptyState v-if="order && !inKitchen.length && !held.length && !picked.length && !rejected.length && !queued.length" icon="utensils-crossed" title="Todavía no hay platos." description="Toca «Tomar pedido» para empezar." />

      <p v-if="order && order.totals.total" class="flex items-center justify-between rounded-card bg-surface-2 px-4 py-3 text-[17px] font-bold">
        Cuenta hasta ahora <UiMoney :value="order.totals.total" class="text-xl font-black" />
      </p>
    </template>

    <!-- Barra de acciones: zona del pulgar -->
    <div ref="bar" class="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 px-4 pt-3 backdrop-blur">
      <div class="mx-auto flex max-w-[560px] flex-col gap-2 pb-3">
        <UiButton v-if="inKitchen.length" variant="success" size="lg" block icon="check-check" :disabled="busy" @click="pickup(inKitchen, `${qtySum(inKitchen)} ${qtySum(inKitchen) === 1 ? 'plato' : 'platos'}`)">
          Recoger todo ({{ qtySum(inKitchen) }} {{ qtySum(inKitchen) === 1 ? 'plato' : 'platos' }})
        </UiButton>
        <UiButton v-if="held.length" variant="secondary" size="lg" block icon="flame" :disabled="busy" @click="fire">Pedir fuertes ({{ qtySum(held) }})</UiButton>
        <div class="flex gap-2">
          <UiButton class="flex-1" size="lg" :icon="isFree ? 'armchair' : 'notebook-pen'" @click="emit('take', { guests: isFree ? guests : undefined })">
            {{ isFree ? (target.channel === 'mesa' ? 'Abrir mesa' : 'Abrir pedido') : 'Tomar pedido' }}
          </UiButton>
          <UiButton v-if="order" variant="secondary" size="lg" icon="ellipsis" aria-label="Más acciones" @click="moreOpen = true">Más</UiButton>
        </div>
      </div>
    </div>

    <UiSheet v-model:open="moreOpen" :title="title" description="Acciones de la cuenta">
      <div class="flex flex-col gap-2 pb-2">
        <UiButton variant="secondary" size="lg" block icon="receipt-text" :disabled="!!order?.billRequestedAt" @click="moreOpen = false; billOpen = true">
          {{ order?.billRequestedAt ? 'Cuenta ya pedida' : 'Pedir la cuenta' }}
        </UiButton>
        <template v-if="target.channel === 'mesa'">
          <UiButton variant="secondary" size="lg" block icon="move-right" @click="moreOpen = false; moveOpen = true">Mover a otra mesa</UiButton>
          <UiButton variant="secondary" size="lg" block icon="merge" @click="moreOpen = false; mergeOpen = true">Unir mesas</UiButton>
          <UiButton v-if="childTables.length" variant="secondary" size="lg" block icon="split" @click="unmerge">Separar mesas ({{ childTables.map((t) => t.label).join(', ') }})</UiButton>
        </template>
      </div>
    </UiSheet>

    <UiDialog v-model:open="billOpen" :title="`¿Pedir la cuenta de ${title}?`" description="Caja la verá de inmediato. Podrás seguir agregando platos.">
      <template #footer="{ close }">
        <div class="flex gap-2">
          <UiButton variant="secondary" class="flex-1" @click="close">Todavía no</UiButton>
          <UiButton class="flex-1" icon="receipt-text" @click="requestBill">Pedir la cuenta</UiButton>
        </div>
      </template>
    </UiDialog>

    <MeseraMoveMergeSheet v-if="order && target.tableId" v-model:move="moveOpen" v-model:merge="mergeOpen" :table-id="target.tableId" :table-label="target.label" :mesera="mesera" @done="onMoved" />
    <MeseraVoidSheet :item="voidItem" :order-id="target.orderId" :mesera="mesera" @update:item="voidItem = $event" @voided="onVoided" />
  </div>
</template>
