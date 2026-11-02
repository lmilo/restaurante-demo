<script setup lang="ts">
/**
 * Cobro de una cuenta: completa o dividida (por puesto, por ítem, partes iguales),
 * propina voluntaria neutral, INC discriminado y pagos mixtos.
 */
import { useCashierState } from '~/composables/caja/useCashier'
import {
  chargeBody, checkCharge, equalDue, equalProgress, isChargeable, pendingOf, suggestedTip, baseOf, tipAmount,
  type SplitMode, type TenderRow, type TipChoice
} from '~/composables/caja/payment'

const emit = defineEmits<{ charged: [r: { documentId: string; change: number; total: number; label: string }] }>()
const cashier = useCashierState()
const { api, toApiError } = useApi()
const toast = useToast()
const session = useSession()
const idem = useIdempotencyKey()

const order = computed(() => cashier.order.value)
const bill = computed(() => cashier.bill.value)
type TipInfo = { enabled: boolean; suggestedRateBps?: number; legend?: string; suggestedAmount?: number; maxTotal?: number; alreadyTipped?: number }
const tipInfo = computed(() => (bill.value?.tips ?? { enabled: false }) as TipInfo)
const tipsOn = computed(() => !!tipInfo.value.enabled)
const label = computed(() => (order.value ? (order.value.channel === 'mesa' ? `Mesa ${order.value.tableLabel}` : 'Para llevar') : ''))

const mode = ref<SplitMode>('full')
const seat = ref<number | null | undefined>(undefined)
const picked = ref<string[]>([])
const parts = ref<number | null>(2)
const tipChoice = ref<TipChoice | null>(null)
const tenders = ref<TenderRow[]>([])
const busy = ref(false)

function reset() {
  mode.value = 'full'
  seat.value = undefined
  picked.value = []
  parts.value = 2
  tipChoice.value = null
  tenders.value = []
}
watch(() => order.value?.id, reset)

const items = computed(() => (order.value?.items ?? []).filter(isChargeable))
const progress = computed(() => (order.value ? equalProgress(order.value.payments) : null))
watch(progress, (p) => {
  if (p) parts.value = p.parts
}, { immediate: true })

const totals = computed(() => order.value?.totals ?? { subtotal: 0, total: 0, tax: 0, paid: 0, tips: 0, balance: 0, draftTotal: 0 })
const balance = computed(() => totals.value.balance)

const seats = computed(() => bill.value?.seats ?? [])
const seatUnpaid = computed(() => (seat.value === undefined ? 0 : (seats.value.find((s) => s.seat === seat.value)?.unpaid ?? 0)))
const itemsDue = computed(() => items.value.filter((i) => picked.value.includes(i.id)).reduce((a, i) => a + pendingOf(i), 0))
const partsN = computed(() => parts.value ?? 2)

const due = computed(() => {
  if (mode.value === 'seat') return seatUnpaid.value
  if (mode.value === 'items') return itemsDue.value
  if (mode.value === 'equal') return equalDue(balance.value, partsN.value, progress.value?.paid ?? 0)
  return balance.value
})

const room = computed(() => Math.max(0, (tipInfo.value.maxTotal ?? 0) - (tipInfo.value.alreadyTipped ?? 0)))
const suggested = computed(() => suggestedTip(due.value, totals.value, room.value, tipInfo.value.suggestedRateBps ?? 1000))
const tip = computed(() => {
  const t = tipsOn.value ? tipAmount(tipChoice.value, suggested.value) : 0
  return t !== null && t > room.value ? null : t
})
const tipInvalid = computed(() => tipChoice.value?.kind === 'other' && tipChoice.value.amount !== null && tipChoice.value.amount > room.value)

const check = computed(() => checkCharge({ due: due.value, tip: tip.value, tipRequired: tipsOn.value, tenders: tenders.value }))
const gap = computed(() => (tenders.value.length ? due.value - check.value.sum : 0))

const base = computed(() => (mode.value === 'full' ? totals.value.subtotal : baseOf(due.value, totals.value)))
const inc = computed(() => due.value - base.value)
const toPay = computed(() => due.value + (tip.value ?? 0))

const breb = computed(() => {
  // La llave Bre-B aún no viaja en settings (ver reporte): se lee si el backend la agrega.
  const s = session.settings.value as Record<string, unknown> | null
  const key = typeof s?.brebKey === 'string' ? s.brebKey : null
  return { key }
})

const blocker = computed(() => {
  if (mode.value === 'seat' && seat.value === undefined) return 'Elige un puesto'
  if (mode.value === 'items' && !picked.value.length) return 'Elige los ítems a cobrar'
  if (mode.value === 'equal' && parts.value === null) return 'Falta el número de partes'
  if (tipInvalid.value) return 'La propina pasa el tope'
  return check.value.reason
})

// Cualquier cambio de cuerpo exige una clave nueva (la misma clave con otro cuerpo da 422)
const body = computed(() => chargeBody({ mode: mode.value, seat: seat.value ?? null, itemIds: picked.value, parts: partsN.value, tip: tip.value ?? 0, tenders: tenders.value }))
watch(() => JSON.stringify(body.value), () => idem.renew())

function toggleItem(id: string) {
  picked.value = picked.value.includes(id) ? picked.value.filter((x) => x !== id) : [...picked.value, id]
}
function setMode(m: string) {
  mode.value = m as SplitMode
  tenders.value = []
}

async function charge() {
  if (blocker.value || !order.value) return
  busy.value = true
  const o = order.value
  const payload = body.value
  const heading = `${label.value} · #${o.number}`
  try {
    const r = await idem.run(async (key) => {
      const res = await api(`/api/cashier/orders/${o.id}/charges`, { method: 'POST', body: payload, idempotencyKey: key, toast: false })
      return res
    })
    const change = r.change ?? 0
    reset()
    cashier.select(r.closed ? null : o.id)
    cashier.refreshAll()
    if (r.closed && r.fiscalDocument) {
      emit('charged', { documentId: r.fiscalDocument.id, change, total: r.due, label: heading })
    } else {
      toast.success(`Cobro registrado. Quedan ${formatMoney(r.bill.order.totals.balance)}.`)
    }
  } catch (e) {
    const err = toApiError(e)
    const text =
      err.code === 'no_open_session' ? 'No hay turno abierto. Abre el turno para cobrar.'
      : err.code === 'tip_over_cap' ? `La propina pasa el tope de ${formatMoney(Number((err.data as { max?: number } | undefined)?.max ?? room.value))}.`
      : err.code === 'amount_mismatch' ? 'Los montos no cuadran con lo que se debe cobrar. Revisa y vuelve a intentar.'
      : err.offline ? 'Sin conexión. No se cobró nada: revisa el internet y repite el cobro.'
      : err.message
    toast.error(text)
    if (['order_not_open', 'invalid_items', 'equal_parts_done', 'no_open_session'].includes(err.code ?? '')) cashier.refreshAll()
  } finally {
    busy.value = false
  }
}

const modes = [
  { value: 'full', label: 'Por orden' },
  { value: 'seat', label: 'Por puesto' },
  { value: 'items', label: 'Por ítem' },
  { value: 'equal', label: 'Iguales' }
]
const itemLabel = (i: (typeof items.value)[number]) => `${i.qty} ${i.name}`
const seatName = (s: number | null) => (s === null ? 'Compartido' : `Puesto ${s}`)
function itemsOfSeat(s: number | null) {
  return items.value.filter((i) => (i.seat ?? null) === s)
}
</script>

<template>
  <div v-if="cashier.detailStatus.value === 'loading'" class="space-y-3" aria-busy="true">
    <UiSkeleton class="h-16" rounded="card" /><UiSkeleton class="h-48" rounded="card" /><UiSkeleton class="h-64" rounded="card" />
  </div>
  <UiCard v-else-if="cashier.detailStatus.value === 'error'">
    <UiBanner tone="danger" icon="wifi-off" title="No pudimos cargar la cuenta" description="La cuenta sigue abierta. Revisa la conexión e intenta de nuevo." />
    <UiButton class="mt-3" variant="secondary" icon="refresh-cw" @click="cashier.loadDetail()">Reintentar</UiButton>
  </UiCard>
  <UiEmptyState v-else-if="!order || !bill" icon="receipt" title="Elige una cuenta para cobrar." description="Las que pidieron la cuenta aparecen primero." class="rounded-card border border-dashed border-line" />

  <div v-else class="flex min-w-0 flex-col gap-4">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <h2 class="text-2xl font-black leading-tight">{{ label }} <span class="text-lg font-bold text-ink-muted" data-money>· Cuenta #{{ order.number }}</span></h2>
        <p class="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <UiStatusBadge v-if="order.billRequestedAt" status="warning" icon="receipt" label="Pidió la cuenta" size="sm" />
          <span v-if="order.guests">{{ order.guests }} comensales</span>
          <span v-if="totals.paid > 0">Pagado <UiMoney :value="totals.paid" /> de <UiMoney :value="totals.total" /></span>
        </p>
      </div>
      <p class="text-right"><span class="caps text-ink-muted">Saldo</span><br /><UiMoney :value="balance" class="text-2xl font-black" /></p>
    </header>

    <UiBanner v-if="!cashier.session.value" tone="danger" icon="lock" title="Sin turno abierto" description="Abre el turno para registrar cobros." />
    <UiBanner v-if="order.items.some((i) => i.status === 'draft')" tone="warning" icon="pencil" title="Hay platos sin enviar a cocina" description="La mesera debe enviarlos antes de cobrar." />

    <UiTabs :model-value="mode" variant="segmented" label="Forma de cobro" :items="modes" block @update:model-value="setMode" />

    <div class="grid min-w-0 gap-4 xl:grid-cols-2">
      <!-- Qué se cobra -->
      <UiCard padding="sm" class="min-w-0 self-start">
        <template v-if="mode === 'full'">
          <h3 class="caps mb-2 text-ink-muted">Detalle de la cuenta</h3>
          <ul class="divide-y divide-line">
            <li v-for="i in items" :key="i.id" class="flex justify-between gap-3 py-2 text-[15px]">
              <span class="min-w-0"><span class="font-bold" data-money>{{ i.qty }}</span> {{ i.name }}
                <span v-if="i.modifiers.length" class="block truncate text-sm text-ink-muted">{{ i.modifiers.map((m) => m.name).join(', ') }}</span></span>
              <UiMoney :value="i.lineTotal" />
            </li>
          </ul>
        </template>

        <template v-else-if="mode === 'seat'">
          <h3 class="caps mb-2 text-ink-muted">Cobrar un puesto</h3>
          <div role="radiogroup" aria-label="Puesto a cobrar" class="grid gap-2">
            <button
              v-for="s in seats" :key="String(s.seat)" type="button" role="radio" :aria-checked="seat === s.seat" :disabled="s.unpaid <= 0"
              class="rounded-control p-3 text-left shadow-[inset_0_0_0_2px_var(--line)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] disabled:opacity-60"
              :class="seat === s.seat ? 'bg-surface-2 shadow-[inset_0_0_0_2px_var(--action)]' : 'hover:bg-surface-2'"
              @click="seat = s.seat; tenders = []"
            >
              <span class="flex items-center justify-between gap-3 font-extrabold">
                <span class="flex items-center gap-2"><Icon v-if="seat === s.seat" name="lucide:circle-check" class="size-5 text-action" aria-hidden="true" />{{ seatName(s.seat) }}</span>
                <span v-if="s.unpaid > 0"><UiMoney :value="s.unpaid" /></span><span v-else class="text-success-fg">Pagado</span>
              </span>
              <span class="mt-1 block text-sm text-ink-muted">{{ itemsOfSeat(s.seat).map(itemLabel).join(' · ') }}</span>
            </button>
          </div>
        </template>

        <template v-else-if="mode === 'items'">
          <h3 class="caps mb-2 text-ink-muted">Toca los ítems de esta cuenta</h3>
          <ul class="space-y-1.5">
            <li v-for="i in items" :key="i.id">
              <button
                type="button" :aria-pressed="picked.includes(i.id)" :disabled="pendingOf(i) <= 0"
                class="flex min-h-tap w-full items-center gap-3 rounded-control px-3 py-2 text-left text-[15px] shadow-[inset_0_0_0_2px_var(--line)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] disabled:opacity-60"
                :class="picked.includes(i.id) ? 'bg-surface-2 shadow-[inset_0_0_0_2px_var(--action)]' : 'hover:bg-surface-2'"
                @click="toggleItem(i.id)"
              >
                <Icon :name="picked.includes(i.id) ? 'lucide:square-check-big' : 'lucide:square'" class="size-5 shrink-0" :class="picked.includes(i.id) && 'text-action'" aria-hidden="true" />
                <span class="min-w-0 flex-1"><span class="font-bold" data-money>{{ i.qty }}</span> {{ i.name }}
                  <span v-if="i.seat" class="ml-1 text-sm text-ink-muted">· Puesto {{ i.seat }}</span></span>
                <span v-if="pendingOf(i) > 0" class="font-bold"><UiMoney :value="pendingOf(i)" /></span><span v-else class="text-sm font-bold text-success-fg">Pagado</span>
              </button>
            </li>
          </ul>
        </template>

        <template v-else>
          <h3 class="caps mb-2 text-ink-muted">Partes iguales</h3>
          <UiField label="Número de partes" :hint="progress ? `Ya se cobraron ${progress.paid} de ${progress.parts}. El número queda fijo.` : 'Entre 2 y 20'">
            <UiNumberInput v-model="parts" :min="2" :max="20" :disabled="!!progress" />
          </UiField>
          <dl class="mt-3 space-y-1 text-[15px]">
            <div class="flex justify-between"><dt class="text-ink-muted">Parte {{ (progress?.paid ?? 0) + 1 }} de {{ partsN }}</dt><dd class="font-extrabold"><UiMoney :value="due" /></dd></div>
            <div v-if="due !== balance && partsN - (progress?.paid ?? 0) > 1" class="flex justify-between text-sm"><dt class="text-ink-muted">La última parte ajusta el residuo del redondeo</dt></div>
          </dl>
        </template>
      </UiCard>

      <!-- Totales, propina, pagos -->
      <div class="flex min-w-0 flex-col gap-4">
        <UiCard padding="sm">
          <dl class="space-y-1 text-[15px]">
            <div class="flex justify-between"><dt class="text-ink-muted">Subtotal</dt><dd><UiMoney :value="base" /></dd></div>
            <div v-for="t in bill.taxes" :key="t.taxCode" class="flex justify-between"><dt class="text-ink-muted">INC {{ t.rateBps / 100 }} % <span class="text-xs">(ya incluido en el precio)</span></dt><dd><UiMoney :value="mode === 'full' ? t.amount : inc" /></dd></div>
            <div class="flex items-baseline justify-between border-t border-line pt-2"><dt class="font-extrabold">Total de esta cuenta</dt><dd class="text-4xl font-black leading-none"><UiMoney :value="due" /></dd></div>
            <div v-if="tipsOn" class="flex justify-between border-t border-dashed border-line pt-2">
              <dt class="text-ink-muted">Propina voluntaria <span class="text-xs">(aparte, sin INC)</span></dt>
              <dd class="font-bold"><UiMoney v-if="tip !== null" :value="tip" /><span v-else class="text-ink-muted">Sin elegir</span></dd>
            </div>
          </dl>
        </UiCard>

        <UiCard v-if="tipsOn" padding="sm">
          <CajaTipSelector v-model="tipChoice" :suggested="suggested" :room="room" :legend="tipInfo.legend" />
        </UiCard>

        <UiCard padding="sm">
          <CajaTenderRows v-model="tenders" :due="due" :tip="tip ?? 0" :gap="gap" :change="check.change" :breb="breb" />
        </UiCard>
      </div>
    </div>

    <!-- Acción principal siempre a la vista -->
    <div class="sticky bottom-0 z-10 -mx-4 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur md:-mx-0 md:rounded-card md:border">
      <UiButton size="lg" block :loading="busy" loading-text="Cobrando" :disabled="!!blocker || !cashier.session.value" icon="hand-coins" @click="charge">
        {{ !cashier.session.value ? 'Abre el turno para cobrar' : (blocker ?? `Cobrar ${formatMoney(toPay)}`) }}
      </UiButton>
      <p v-if="tip && !blocker" class="mt-1.5 text-center text-sm text-ink-muted">Incluye <UiMoney :value="tip" /> de propina voluntaria</p>
    </div>
  </div>
</template>
