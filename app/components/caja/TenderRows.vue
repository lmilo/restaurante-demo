<script setup lang="ts">
import { selectOnFocus } from '~/composables/caja/payment'
/**
 * Pagos mixtos: cada medio agrega una fila con monto y referencia (obligatoria salvo efectivo).
 * Efectivo: lo recibido y el cambio. La propina viaja en la primera fila, aquí solo se muestra.
 */
import type { PaymentMethod } from '~~/shared/types'
import { METHOD_ICON, METHOD_LABEL, REFERENCE_MIN, type TenderRow } from '~/composables/caja/payment'

const props = defineProps<{ orderId: string; due: number; tip: number; gap: number; change: number; breb: { key: string | null; qrUrl: string | null } }>()
const rows = defineModel<TenderRow[]>({ required: true })

const methods = Object.keys(METHOD_LABEL) as PaymentMethod[]
const touched = ref<Record<string, boolean>>({})
const { api } = useApi()
/** Referencia ya usada en otra cuenta del turno: avisa y deja seguir (el voucher del datáfono puede repetirse) */
const reused = ref<Record<string, string>>({})
async function checkRef(r: TenderRow) {
  touched.value[r.uid] = true
  const ref = r.reference.trim()
  if (r.method === 'efectivo' || ref.length < REFERENCE_MIN) return delete reused.value[r.uid]
  try {
    const res = await api(`/api/cashier/orders/${props.orderId}/reference-check`, { query: { method: r.method, reference: ref }, toast: false })
    if (res.used) reused.value[r.uid] = `Ya usada en ${res.channel === 'mesa' || res.channel === 'qr' ? `la mesa ${res.label}` : res.channel === 'barra' ? `la cuenta de ${res.label}` : `la cuenta #L-${res.orderNumber}`}. Puedes seguir si es correcto.`
    else delete reused.value[r.uid]
  } catch {
    // el aviso es opcional: el cobro no depende de esta consulta
  }
}
const list = ref<HTMLElement | null>(null)

function add(method: PaymentMethod) {
  const amount = props.gap > 0 ? props.gap : rows.value.length ? null : props.due
  const uid = uuidv7()
  rows.value = [...rows.value, { uid, method, amount, reference: '', received: null }]
  // El foco va al dato que falta: la referencia (o lo recibido en efectivo), no se queda en el botón
  void nextTick(() => {
    const inputs = list.value?.querySelectorAll<HTMLInputElement>(`[data-row="${uid}"] input`)
    inputs?.[inputs.length - 1]?.focus()
  })
}
function remove(uid: string) {
  rows.value = rows.value.filter((r) => r.uid !== uid)
}
function patch(uid: string, p: Partial<TenderRow>) {
  rows.value = rows.value.map((r) => (r.uid === uid ? { ...r, ...p } : r))
}
/** Billetes redondos que cubren lo que hay que recibir (el monto exacto ya es el chip «Exacto») */
function quick(need: number) {
  return [...new Set([10000, 20000, 50000, 100000].map((b) => Math.ceil(need / b) * b))].filter((q) => q > need).slice(0, 3)
}
function need(row: TenderRow, i: number) {
  return (row.amount ?? 0) + (i === 0 ? props.tip : 0)
}
function refError(r: TenderRow) {
  return r.method !== 'efectivo' && touched.value[r.uid] && r.reference.trim().length < REFERENCE_MIN ? `Escribe al menos ${REFERENCE_MIN} caracteres de la referencia.` : null
}
const hasBreb = computed(() => rows.value.some((r) => r.method === 'breb'))
</script>

<template>
  <section aria-labelledby="medios-h" class="min-w-0">
    <div class="mb-2 flex items-baseline justify-between gap-3">
      <h3 id="medios-h" class="text-[15px] font-bold">Medios de pago</h3>
      <p class="text-sm font-bold" aria-live="polite" :class="gap > 0 ? 'text-warning-fg' : gap < 0 ? 'text-danger-fg' : rows.length ? 'text-success-fg' : 'text-ink-muted'">
        <template v-if="!rows.length">Toca un medio para empezar</template>
        <template v-else-if="gap > 0">Falta <UiMoney :value="gap" /></template>
        <template v-else-if="gap < 0">Sobra <UiMoney :value="-gap" /></template>
        <template v-else><Icon name="lucide:circle-check" class="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />Montos cuadran</template>
      </p>
    </div>

    <div class="grid grid-cols-3 gap-2 2xl:grid-cols-6">
      <button
        v-for="m in methods"
        :key="m"
        type="button"
        :data-demo="`tender-${m}`"
        class="inline-flex min-h-tap flex-col items-center justify-center gap-0.5 rounded-control bg-surface px-1 text-[14px] font-bold leading-tight shadow-[inset_0_0_0_2px_var(--line-strong)] transition-[background-color,transform] duration-(--dur-fast) hover:bg-surface-2 active:scale-[.98] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
        :aria-label="`Agregar pago con ${METHOD_LABEL[m]}`"
        @click="add(m)"
      >
        <Icon :name="`lucide:${METHOD_ICON[m]}`" class="size-5" aria-hidden="true" />
        {{ METHOD_LABEL[m] }}
      </button>
    </div>

    <ul v-if="rows.length" ref="list" class="mt-3 space-y-2">
      <li v-for="(r, i) in rows" :key="r.uid" :data-row="r.uid" class="rounded-card border border-line bg-surface-2 p-3">
        <div class="flex items-center justify-between gap-2">
          <p class="flex items-center gap-2 font-extrabold"><Icon :name="`lucide:${METHOD_ICON[r.method]}`" class="size-5" aria-hidden="true" />{{ METHOD_LABEL[r.method] }}</p>
          <UiIconButton icon="trash-2" :label="`Quitar pago con ${METHOD_LABEL[r.method]}`" @click="remove(r.uid)" />
        </div>
        <div class="mt-2 grid gap-3 2xl:grid-cols-2">
          <UiField label="Monto (sin propina)">
            <UiNumberInput :model-value="r.amount" money :step="1000" :min="0" class="w-full" @update:model-value="patch(r.uid, { amount: $event })" @focus="selectOnFocus" />
          </UiField>
          <UiField v-if="r.method !== 'efectivo'" :label="r.method === 'datafono' ? 'Voucher o referencia' : 'Referencia'" :error="refError(r)" required>
            <UiInput :model-value="r.reference" maxlength="40" @update:model-value="patch(r.uid, { reference: String($event) }); delete reused[r.uid]" @blur="checkRef(r)" />
            <p v-if="reused[r.uid]" class="mt-1 flex items-start gap-1.5 text-sm font-bold text-warning-fg" role="status"><Icon name="lucide:triangle-alert" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />{{ reused[r.uid] }}</p>
          </UiField>
          <UiField v-else label="Recibido" :hint="i === 0 && tip > 0 ? `Incluye la propina: debe cubrir ${formatMoney(need(r, i))}` : undefined">
            <UiNumberInput :model-value="r.received" money :step="1000" :min="0" class="w-full" @update:model-value="patch(r.uid, { received: $event })" @focus="selectOnFocus" />
          </UiField>
        </div>
        <div v-if="r.method === 'efectivo' && r.amount" class="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" :aria-pressed="r.received === null" class="min-h-tap rounded-control px-3 text-sm font-bold shadow-[inset_0_0_0_1.5px_var(--line-strong)] hover:bg-surface focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]" :class="r.received === null && 'bg-surface shadow-[inset_0_0_0_2px_var(--action)]'" @click="patch(r.uid, { received: null })">Exacto · {{ formatMoney(need(r, i)) }}</button>
          <button v-for="q in quick(need(r, i))" :key="q" type="button" :aria-pressed="r.received === q" class="min-h-tap rounded-control px-3 text-sm font-bold shadow-[inset_0_0_0_1.5px_var(--line-strong)] hover:bg-surface focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]" :class="r.received === q && 'bg-surface shadow-[inset_0_0_0_2px_var(--action)]'" @click="patch(r.uid, { received: q })">{{ formatMoney(q) }}</button>
          <p v-if="r.received !== null && r.received >= need(r, i)" class="ml-auto text-[15px] font-extrabold text-success-fg">Cambio <UiMoney :value="r.received - need(r, i)" /></p>
        </div>
      </li>
    </ul>

    <div v-if="hasBreb" class="mt-3 flex items-center gap-4 rounded-card border border-dashed border-line-strong p-3">
      <img v-if="breb.qrUrl" :src="breb.qrUrl" alt="QR Bre-B del negocio" width="80" height="80" class="size-20 shrink-0 rounded-control border border-line bg-white object-contain p-1" >
      <span v-else class="flex size-20 shrink-0 items-center justify-center rounded-control bg-surface-2 text-ink-muted" aria-hidden="true"><Icon name="lucide:qr-code" class="size-10" /></span>
      <div class="min-w-0 text-[15px]">
        <p class="font-bold">Llave Bre-B del negocio</p>
        <p v-if="breb.key" class="font-mono text-xl font-bold break-all" data-money>{{ breb.key }}</p>
        <p v-if="breb.key" class="text-sm text-ink-muted">Díctala al cliente y confirma el pago con su comprobante.</p>
        <p v-else class="text-ink-muted">Aún no hay llave registrada. Pide al administrador que la agregue; mientras tanto, confirma el pago con el comprobante del cliente.</p>
      </div>
    </div>

    <p v-if="change > 0" class="mt-3 rounded-control bg-success-bg px-4 py-3 text-lg font-extrabold text-success-fg" aria-live="polite">
      <Icon name="lucide:hand-coins" class="mr-2 inline size-5 align-[-3px]" aria-hidden="true" />Devuelve de cambio <UiMoney :value="change" />
    </p>
  </section>
</template>
