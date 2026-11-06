<script setup lang="ts">
/** Planes: lista de precios vigente, cuántos bares hay en cada plan y edición con fecha de vigencia */
import type { PlatformPrices, PlatformTenants } from '~~/shared/types/api'
import type { Plan, PriceItem } from '~~/shared/utils/pricing'

definePageMeta({ layout: 'plataforma' })
useProductSurface('Planes')

const { api } = usePlatformApi()
const prices = await useAsyncData('pf-prices', () => api<PlatformPrices>('/api/platform/prices'))
const tenants = await useAsyncData('pf-tenants', () => api<PlatformTenants>('/api/platform/tenants'))
const loading = computed(() => (prices.status.value === 'pending' && !prices.data.value) || (tenants.status.value === 'pending' && !tenants.data.value))
const failed = computed(() => prices.error.value ?? tenants.error.value)
const reload = () => Promise.all([prices.refresh(), tenants.refresh()])

const ITEMS: { item: PriceItem; label: string; help: string }[] = [
  { item: 'base', label: 'Comandas', help: 'Base obligatoria; incluye la carta pública' },
  { item: 'qrOrdering', label: '+ Pedido QR', help: 'Se suma a la base' },
  { item: 'cashier', label: '+ Caja', help: 'Se suma a la base' },
  { item: 'all', label: 'Todo', help: 'Comandas + QR + Caja; precio propio' },
  { item: 'installation', label: 'Instalación', help: 'Pago único' }
]

/** Fecha de hoy en Bogotá (así se pactan los precios) */
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })

const current = computed(() => prices.data.value?.current)
const upcoming = computed(() => (prices.data.value?.history ?? []).filter((h) => h.effectiveFrom > today()))

/** Cuántos bares hay en cada combinación (los demo no pagan, pero cuentan como uso del plan) */
const counts = computed(() => {
  const c: Record<Plan, number> = { comandas: 0, comandas_qr: 0, comandas_caja: 0, todo: 0 }
  for (const t of tenants.data.value ?? []) c[t.plan as Plan]++
  return c
})
const PLANS = (Object.keys(PLAN_LABEL) as Plan[]).map((p) => ({ plan: p, label: PLAN_LABEL[p] }))
const planPrice = (p: Plan) => {
  const m = { comandas: { cashier: false, qrOrdering: false }, comandas_qr: { cashier: false, qrOrdering: true }, comandas_caja: { cashier: true, qrOrdering: false }, todo: { cashier: true, qrOrdering: true } }[p]
  return current.value ? listMonthly(m, current.value) : 0
}

// ── Editar un precio ─────────────────────────────────────────────
const open = ref(false)
const editing = ref<PriceItem>('base')
const amount = ref('')
const from = ref('')
const act = usePlatformAction()
function edit(item: PriceItem) {
  editing.value = item
  amount.value = current.value ? String(current.value[item]) : ''
  from.value = today()
  act.error.value = null
  open.value = true
}
const amountN = computed(() => parsePesos(amount.value))
const amountErr = computed(() => pesosError(amount.value, { required: true }))
const valid = computed(() => amountN.value !== null && /^\d{4}-\d{2}-\d{2}$/.test(from.value) && from.value >= today())
async function save() {
  const ok = await act.run(async () => {
    await api('/api/platform/prices', { method: 'POST', body: { item: editing.value, amount: amountN.value, effectiveFrom: from.value } })
    return true
  })
  if (ok) {
    open.value = false
    act.notice.value = `Precio de «${ITEMS.find((i) => i.item === editing.value)?.label}» guardado desde el ${fechaCorta(from.value)}.`
    await reload()
  }
}
const labelOf = (item: string) => ITEMS.find((i) => i.item === item)?.label ?? item
</script>

<template>
  <div>
    <div class="pf-head">
      <div>
        <h1 class="pf-title or-display">Planes</h1>
        <p class="pf-sub">Precios de lista en pesos, IVA incluido. Un cambio solo afecta los cobros que se generen después.</p>
      </div>
    </div>

    <p class="pf-ok" role="status" style="margin-bottom: 1rem">{{ act.notice.value }}</p>

    <div>
      <div v-if="loading" role="status" aria-busy="true"><span class="sr-only">Cargando precios…</span><div v-for="i in 5" :key="i" class="pf-skel" /></div>
      <div v-else-if="failed" class="pf-notice pf-notice--bad" role="alert">
        <div class="pf-stack" style="gap: 0.5rem">
          <span>{{ platformErrorText(failed) }}</span>
          <button type="button" class="pf-btn pf-btn--secondary pf-btn--sm" style="align-self: start" @click="reload()">Reintentar</button>
        </div>
      </div>
      <template v-else-if="current">
        <section class="pf-card" aria-labelledby="pf-lista">
          <div class="pf-card__head"><h2 id="pf-lista" class="pf-h2">Lista vigente</h2></div>
          <div class="pf-tablewrap">
            <table class="pf-table">
              <caption>Precios de lista vigentes</caption>
              <thead><tr><th scope="col">Concepto</th><th scope="col">Nota</th><th scope="col" class="is-num">Precio</th><th scope="col"><span class="sr-only">Acciones</span></th></tr></thead>
              <tbody>
                <tr v-for="i in ITEMS" :key="i.item">
                  <td><strong>{{ i.label }}</strong></td>
                  <td class="pf-muted">{{ i.help }}</td>
                  <td class="is-num">{{ pesos(current[i.item]) }}</td>
                  <td class="is-actions"><button type="button" class="pf-btn pf-btn--ghost pf-btn--sm" :aria-label="`Editar el precio de ${i.label}`" @click="edit(i.item)">Editar</button></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="pf-card" aria-labelledby="pf-comb">
          <div class="pf-card__head"><h2 id="pf-comb" class="pf-h2">Bares por combinación</h2></div>
          <div class="pf-tablewrap">
            <table class="pf-table">
              <caption>Cuántos bares hay en cada combinación</caption>
              <thead><tr><th scope="col">Plan</th><th scope="col" class="is-num">Precio de lista</th><th scope="col" class="is-num">Bares</th></tr></thead>
              <tbody>
                <tr v-for="p in PLANS" :key="p.plan">
                  <td>{{ p.label }}</td>
                  <td class="is-num">{{ pesos(planPrice(p.plan)) }}</td>
                  <td class="is-num">{{ counts[p.plan] }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section v-if="upcoming.length" class="pf-card" aria-labelledby="pf-prox">
          <div class="pf-card__head"><h2 id="pf-prox" class="pf-h2">Cambios programados</h2></div>
          <div class="pf-tablewrap">
            <table class="pf-table">
              <caption>Cambios de precio programados</caption>
              <thead><tr><th scope="col">Concepto</th><th scope="col">Desde</th><th scope="col" class="is-num">Precio</th></tr></thead>
              <tbody>
                <tr v-for="h in upcoming" :key="h.id"><td>{{ labelOf(h.item) }}</td><td class="is-nowrap">{{ fechaCorta(h.effectiveFrom) }}</td><td class="is-num">{{ pesos(h.amount) }}</td></tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>
    </div>

    <PlataformaDialog v-model:open="open" :busy="act.busy.value" :title="`Precio de ${labelOf(editing)}`" description="El nuevo precio rige desde la fecha que elijas. Los cobros ya generados no cambian.">
      <form class="pf-stack" novalidate @submit.prevent="valid && save()">
        <div class="pf-field">
          <label for="pf-amount">Precio en pesos</label>
          <input id="pf-amount" v-model="amount" class="pf-input pf-input--mono" inputmode="numeric" autocomplete="off" :aria-invalid="!!amountErr" :aria-describedby="amountErr ? 'pf-amount-e' : 'pf-amount-h'">
          <p v-if="amountErr" id="pf-amount-e" class="pf-err" role="alert">{{ amountErr }}</p>
          <p v-else id="pf-amount-h" class="pf-hint">Se verá como {{ pesos(amountN) }}.</p>
        </div>
        <div class="pf-field">
          <label for="pf-from">Vigente desde</label>
          <input id="pf-from" v-model="from" class="pf-input" type="date" :min="today()">
          <p class="pf-err">{{ from && from < today() ? 'La fecha no puede ser pasada.' : '' }}</p>
        </div>
        <p class="pf-err" role="alert">{{ act.error.value }}</p>
        <div class="pf-dialog__foot" style="margin-top: 0">
          <button type="button" class="pf-btn pf-btn--secondary" @click="open = false">Cancelar</button>
          <button type="submit" class="pf-btn" :disabled="!valid || act.busy.value">{{ act.busy.value ? 'Guardando…' : 'Guardar precio' }}</button>
        </div>
      </form>
    </PlataformaDialog>
  </div>
</template>
