<script setup lang="ts">
/**
 * Cobros del mes (manual, sin pasarela). Abrir un mes no escribe nada: lo que falta se muestra como «Por generar»
 * (calculado con los precios de hoy) y el botón «Generar» lo crea y congela, solo para el mes actual o el anterior.
 * El panel sugiere «Marcar Debe» si el corte pasó sin pago, pero nunca cambia el estado solo.
 */
import type { PlatformCharge, PlatformCharges } from '~~/shared/types/api'

definePageMeta({ layout: 'plataforma' })
useProductSurface('Cobros')

const { api } = usePlatformApi()
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
const currentMonth = today().slice(0, 7)
const picked = ref(currentMonth)
// Vaciar el selector (el ✕ del input month) no es un mes: se sigue mostrando el actual y se avisa
const month = computed(() => picked.value || currentMonth)
const { data, status, error, refresh } = await useAsyncData('pf-charges', () => api<PlatformCharges>('/api/platform/charges', { query: { month: month.value } }), { watch: [month] })

const rows = computed(() => [...(data.value?.charges ?? [])].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.tenant.name.localeCompare(b.tenant.name, 'es')))
const totals = computed(() => ({
  expected: rows.value.reduce((s, c) => s + c.amountExpected, 0),
  paid: rows.value.reduce((s, c) => s + (c.amountPaid ?? 0), 0),
  pending: rows.value.filter((c) => !c.paid).length
}))
const freeBars = computed(() => data.value?.freeBars ?? [])
const planned = computed(() => [...(data.value?.planned ?? [])].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.tenant.name.localeCompare(b.tenant.name, 'es')))
const plannedTotal = computed(() => planned.value.reduce((s, c) => s + c.amountExpected, 0))
const canGenerate = computed(() => data.value?.canGenerate ?? false)
const generable = computed(() => data.value?.generableMonths ?? [])

// ── Generar cobros del mes ───────────────────────────────────────
const gen = usePlatformAction()
const generate = () =>
  gen.run(async () => {
    const r = await api<{ month: string; created: number }>('/api/platform/charges/generate', { method: 'POST', body: { month: month.value } })
    gen.notice.value = r.created === 1 ? `Se generó 1 cobro de ${r.month}.` : `Se generaron ${r.created} cobros de ${r.month}.`
    await refresh()
  })
const METHODS = [
  { v: 'breb', label: 'Bre-B' },
  { v: 'transferencia', label: 'Transferencia' },
  { v: 'efectivo', label: 'Efectivo' },
  { v: 'otro', label: 'Otro' }
]
const methodLabel = (m: string | null) => METHODS.find((x) => x.v === m)?.label ?? '—'
const isAnnual = (c: PlatformCharge) => c.periodEnd.slice(0, 7) !== c.periodStart.slice(0, 7)
const stateOf = (c: PlatformCharge) => (c.paid ? 'paid' : c.dueDate < today() ? 'late' : 'open')

// ── Registrar pago ───────────────────────────────────────────────
const payOpen = ref(false)
const target = ref<PlatformCharge | null>(null)
const f = reactive({ amount: '', paidAt: '', method: 'breb', reference: '', notes: '' })
const pay = usePlatformAction()
function askPay(c: PlatformCharge) {
  target.value = c
  f.amount = String(c.amountExpected)
  f.paidAt = today()
  f.method = 'breb'
  f.reference = ''
  f.notes = ''
  pay.error.value = null
  payOpen.value = true
}
const amountErr = computed(() => pesosError(f.amount, { required: true }))
const payValid = computed(() => !amountErr.value && /^\d{4}-\d{2}-\d{2}$/.test(f.paidAt))
async function savePay() {
  const c = target.value
  if (!c) return
  const ok = await pay.run(async () => {
    await api(`/api/platform/charges/${c.id}`, {
      method: 'PATCH',
      body: { amountPaid: parsePesos(f.amount), paidAt: f.paidAt, method: f.method, reference: f.reference.trim() || null, notes: f.notes.trim() || null }
    })
    return true
  })
  if (ok) {
    payOpen.value = false
    pay.notice.value = `Pago de ${c.tenant.name} registrado.`
    restorable.value = c.tenant.status === 'past_due' || c.tenant.status === 'suspended' ? c.tenant : null
    await refresh()
  }
}
/** Tras un pago, si el bar estaba en Debe o Pausado, se ofrece devolverlo a Al día (no es automático) */
const restorable = ref<PlatformCharge['tenant'] | null>(null)

// ── Cambiar estado (Marcar Debe / Volver a Al día) ───────────────
const stOpen = ref(false)
const stTarget = ref<{ slug: string; name: string; to: 'past_due' | 'active'; from?: string } | null>(null)
const reason = ref('')
const st = usePlatformAction()
function askStatus(t: { slug: string; name: string; status?: string }, to: 'past_due' | 'active') {
  stTarget.value = { slug: t.slug, name: t.name, to, from: t.status }
  reason.value = to === 'past_due' ? `Mensualidad de ${month.value} sin pago pasado el corte` : `Pagó la mensualidad de ${month.value}`
  st.error.value = null
  stOpen.value = true
}
async function saveStatus() {
  const t = stTarget.value
  if (!t) return
  const ok = await st.run(async () => {
    await api(`/api/platform/tenants/${t.slug}/status`, { method: 'POST', body: { status: t.to, reason: reason.value.trim() } })
    return true
  })
  if (ok) {
    stOpen.value = false
    pay.notice.value = t.to === 'past_due' ? `${t.name} quedó en Debe.` : `${t.name} volvió a Al día.`
    restorable.value = null
    await refresh()
  }
}
</script>

<template>
  <div>
    <div class="pf-head">
      <div>
        <h1 class="pf-title or-display">Cobros</h1>
        <p class="pf-sub">Ordenados por día de corte. El pago se anota a mano; el estado del bar lo cambias tú.</p>
      </div>
      <div class="pf-field">
        <label for="pf-month">Mes</label>
        <input id="pf-month" v-model="picked" class="pf-input pf-input--mono" type="month" aria-describedby="pf-month-h">
        <p id="pf-month-h" class="pf-hint" role="status">{{ picked ? '' : `Elige un mes. Mientras tanto se muestra ${month}.` }}</p>
      </div>
    </div>

    <div aria-live="polite">
      <div v-if="gen.notice.value" class="pf-notice pf-notice--ok" role="status" style="margin-bottom: 1rem"><span>{{ gen.notice.value }}</span></div>
      <div v-if="pay.notice.value" class="pf-notice pf-notice--ok" role="status" style="margin-bottom: 1rem">
        <span>{{ pay.notice.value }}</span>
        <button v-if="restorable" type="button" class="pf-link" @click="askStatus(restorable, 'active')">Volver a Al día</button>
      </div>
    </div>

    <div>
      <div v-if="status === 'pending' && !data" role="status" aria-busy="true"><span class="sr-only">Cargando cobros…</span><div v-for="i in 5" :key="i" class="pf-skel" /></div>
      <div v-else-if="error" class="pf-notice pf-notice--bad" role="alert">
        <div class="pf-stack" style="gap: 0.5rem">
          <span>{{ platformErrorText(error) }}</span>
          <button type="button" class="pf-btn pf-btn--secondary pf-btn--sm" style="align-self: start" @click="refresh()">Reintentar</button>
        </div>
      </div>
      <div v-else-if="!rows.length && !freeBars.length && !planned.length" class="pf-empty">
        <Icon name="lucide:receipt" size="32" aria-hidden="true" />
        <strong>No hay cobros en este mes</strong>
        <span>Los bares demo y los pausados no generan cobro, y los bares nuevos cobran desde el primer corte tras sus meses gratis.</span>
      </div>
      <template v-else>
        <section v-if="freeBars.length" class="pf-card" aria-labelledby="pf-free-h" style="margin-bottom: 1rem">
          <div class="pf-card__head"><h2 id="pf-free-h" class="pf-h2">En meses gratis</h2><span class="pf-hint">No generan cobro en {{ month }}.</span></div>
          <ul class="pf-stack" style="gap: 0.5rem; padding: 0; list-style: none; margin: 0">
            <li v-for="b in freeBars" :key="b.slug">
              <NuxtLink :to="`/plataforma/bares/${b.slug}`" class="pf-rowlink">{{ b.name }}</NuxtLink>
              <span class="pf-chip pf-chip--ok" style="margin-left: 0.5rem">Gratis hasta {{ fechaCorta(b.billingStartsOn) }}</span>
            </li>
          </ul>
        </section>
        <section v-if="planned.length" class="pf-card" aria-labelledby="pf-plan-h" style="margin-bottom: 1rem">
          <div class="pf-card__head">
            <h2 id="pf-plan-h" class="pf-h2">Por generar</h2>
            <span class="pf-hint">Calculado con los precios de hoy; aún no está guardado.</span>
          </div>
          <div class="pf-tablewrap">
            <table class="pf-table">
              <caption class="sr-only">Cobros por generar de {{ month }}</caption>
              <thead>
                <tr>
                  <th scope="col">Bar</th>
                  <th scope="col" class="is-num">Corte</th>
                  <th scope="col" class="is-num">Esperado</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in planned" :key="c.tenant.id">
                  <td><NuxtLink :to="`/plataforma/bares/${c.tenant.slug}`" class="pf-rowlink">{{ c.tenant.name }}</NuxtLink></td>
                  <td class="is-num">{{ c.dueDate.slice(8) }}</td>
                  <td class="is-num">{{ pesos(c.amountExpected) }}</td>
                  <td><span class="pf-chip">Por generar</span></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="pf-actions" style="margin-top: 1rem">
            <button type="button" class="pf-btn" :disabled="!canGenerate || gen.busy.value" aria-describedby="pf-gen-h" @click="generate">{{ gen.busy.value ? 'Generando…' : `Generar cobros de ${month}` }}</button>
            <span id="pf-gen-h" class="pf-hint">
              <template v-if="canGenerate">Al generar, el monto de {{ pesos(plannedTotal) }} queda fijo aunque cambies el plan después.</template>
              <template v-else>Solo puedes generar el mes actual ({{ generable[1] }}) o el anterior ({{ generable[0] }}).</template>
            </span>
          </div>
          <p class="pf-err" role="alert">{{ gen.error.value }}</p>
        </section>
        <div v-if="!rows.length && !planned.length" class="pf-empty">
          <strong>Ningún cobro en este mes</strong>
          <span>Los bares de arriba empiezan a cobrar en la fecha indicada.</span>
        </div>
        <template v-else-if="rows.length">
        <div class="pf-kpis">
          <div class="pf-kpi"><span class="or-label pf-muted">Por cobrar</span><div class="pf-kpi__v">{{ pesos(totals.expected) }}</div></div>
          <div class="pf-kpi"><span class="or-label pf-muted">Cobrado</span><div class="pf-kpi__v">{{ pesos(totals.paid) }}</div></div>
          <div class="pf-kpi"><span class="or-label pf-muted">Sin pagar</span><div class="pf-kpi__v">{{ totals.pending }}</div></div>
        </div>
        <div class="pf-tablewrap">
          <table class="pf-table">
            <caption>Cobros del mes {{ month }}</caption>
            <thead>
              <tr>
                <th scope="col">Bar</th>
                <th scope="col" class="is-num">Corte</th>
                <th scope="col" class="is-num">Esperado</th>
                <th scope="col" class="is-num">Pagado</th>
                <th scope="col">Pago</th>
                <th scope="col">Estado</th>
                <th scope="col"><span class="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in rows" :key="c.id">
                <td>
                  <NuxtLink :to="`/plataforma/bares/${c.tenant.slug}`" class="pf-rowlink">{{ c.tenant.name }}</NuxtLink>
                  <span v-if="isAnnual(c)" class="pf-chip" style="margin-left: 0.5rem">Anual</span>
                </td>
                <td class="is-num">{{ c.dueDate.slice(8) }}</td>
                <td class="is-num">{{ pesos(c.amountExpected) }}</td>
                <td class="is-num">{{ c.amountPaid === null ? '—' : pesos(c.amountPaid) }}</td>
                <td class="is-nowrap">{{ c.paidAt ? `${fechaCorta(c.paidAt)} · ${methodLabel(c.method)}` : '—' }}</td>
                <td>
                  <span v-if="stateOf(c) === 'paid'" class="pf-chip pf-chip--ok">Pagado</span>
                  <span v-else-if="stateOf(c) === 'late'" class="pf-chip pf-chip--warn">Corte pasado</span>
                  <span v-else class="pf-chip">Pendiente</span>
                  <PlataformaStatusChip v-if="c.tenant.status !== 'active'" :status="c.tenant.status" style="margin-left: 0.375rem" />
                </td>
                <td class="is-actions">
                  <button type="button" class="pf-btn pf-btn--ghost pf-btn--sm" :aria-label="`${c.paid ? 'Editar pago' : 'Registrar pago'} de ${c.tenant.name}`" @click="askPay(c)">{{ c.paid ? 'Editar pago' : 'Registrar pago' }}</button>
                  <button v-if="c.suggestPastDue" type="button" class="pf-btn pf-btn--secondary pf-btn--sm" :aria-label="`Marcar Debe a ${c.tenant.name}`" @click="askStatus(c.tenant, 'past_due')">Marcar Debe</button>
                  <button v-if="c.paid && (c.tenant.status === 'past_due' || c.tenant.status === 'suspended')" type="button" class="pf-btn pf-btn--secondary pf-btn--sm" :aria-label="`Volver a Al día a ${c.tenant.name}`" @click="askStatus(c.tenant, 'active')">Volver a Al día</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        </template>
      </template>
    </div>

    <PlataformaDialog v-model:open="payOpen" :busy="pay.busy.value" :title="`Pago de ${target?.tenant.name ?? ''}`" :description="target ? `Mensualidad esperada: ${pesos(target.amountExpected)}.` : undefined">
      <form class="pf-stack" novalidate @submit.prevent="payValid && savePay()">
        <div class="pf-grid">
          <div class="pf-field">
            <label for="pf-pamount">Monto pagado</label>
            <input id="pf-pamount" v-model="f.amount" class="pf-input pf-input--mono" inputmode="numeric" autocomplete="off" :aria-invalid="!!amountErr" :aria-describedby="amountErr ? 'pf-pamount-e' : undefined">
            <p v-if="amountErr" id="pf-pamount-e" class="pf-err" role="alert">{{ amountErr }}</p>
          </div>
          <div class="pf-field">
            <label for="pf-pdate">Fecha del pago</label>
            <input id="pf-pdate" v-model="f.paidAt" class="pf-input" type="date">
          </div>
        </div>
        <div class="pf-field">
          <label for="pf-pmethod">Medio</label>
          <select id="pf-pmethod" v-model="f.method" class="pf-select"><option v-for="m in METHODS" :key="m.v" :value="m.v">{{ m.label }}</option></select>
        </div>
        <div class="pf-field">
          <label for="pf-pref">Referencia (opcional)</label>
          <input id="pf-pref" v-model="f.reference" class="pf-input pf-input--mono" maxlength="120" autocomplete="off">
        </div>
        <div class="pf-field">
          <label for="pf-pnotes">Notas (opcional)</label>
          <textarea id="pf-pnotes" v-model="f.notes" class="pf-textarea" maxlength="500" />
        </div>
        <p class="pf-err" role="alert">{{ pay.error.value }}</p>
        <div class="pf-dialog__foot" style="margin-top: 0">
          <button type="button" class="pf-btn pf-btn--secondary" @click="payOpen = false">Cancelar</button>
          <button type="submit" class="pf-btn" :disabled="!payValid || pay.busy.value">{{ pay.busy.value ? 'Guardando…' : 'Guardar pago' }}</button>
        </div>
      </form>
    </PlataformaDialog>

    <PlataformaDialog v-model:open="stOpen" :busy="st.busy.value" :title="stTarget?.to === 'past_due' ? `¿Marcar Debe a ${stTarget?.name}?` : `¿Volver a Al día a ${stTarget?.name}?`" :description="stTarget?.to === 'past_due' ? 'El bar sigue operando; su administrador ve el aviso de pago pendiente.' : stTarget?.from === 'suspended' ? 'El bar vuelve a operar: puede abrir mesas y crear pedidos otra vez.' : 'Se quita el aviso de pago pendiente.'">
      <form class="pf-stack" novalidate @submit.prevent="reason.trim().length >= 3 && saveStatus()">
        <div class="pf-field">
          <label for="pf-sreason">Motivo (queda en el rastro)</label>
          <textarea id="pf-sreason" v-model="reason" class="pf-textarea" maxlength="300" />
        </div>
        <p class="pf-err" role="alert">{{ st.error.value }}</p>
        <div class="pf-dialog__foot" style="margin-top: 0">
          <button type="button" class="pf-btn pf-btn--secondary" @click="stOpen = false">Cancelar</button>
          <button type="submit" class="pf-btn" :disabled="reason.trim().length < 3 || st.busy.value">{{ st.busy.value ? 'Guardando…' : stTarget?.to === 'past_due' ? 'Marcar Debe' : 'Volver a Al día' }}</button>
        </div>
      </form>
    </PlataformaDialog>
  </div>
</template>
