<script setup lang="ts">
/**
 * Plan y cobro. Los módulos se encienden SOLO aquí (en el admin del bar son de solo lectura) y se cobran
 * desde el mes siguiente: el monto de cada cobro se congela al generarlo. El resto es la cuenta
 * (platform.accounts): tipo, precio pactado, ciclo, segunda sede, instalación, corte y contacto.
 */
import type { PlatformTenantDetail } from '~~/shared/types/api'

const props = defineProps<{ detail: PlatformTenantDetail }>()
const emit = defineEmits<{ saved: [] }>()
const { api } = usePlatformApi()

// ── Módulos ──────────────────────────────────────────────────────
const modules = reactive({ ...props.detail.modules })
const modsChanged = computed(() => (['cashier', 'qrOrdering', 'publicMenu'] as const).filter((k) => modules[k] !== props.detail.modules[k]))
const mods = usePlatformAction()
const saveModules = () =>
  mods.run(async () => {
    const patch: Record<string, boolean> = {}
    for (const k of modsChanged.value) patch[k] = modules[k]
    await api(`/api/platform/tenants/${props.detail.slug}/modules`, { method: 'PATCH', body: patch })
    emit('saved')
  }, 'Módulos guardados. Se cobran desde el mes siguiente.')

// ── Cuenta ───────────────────────────────────────────────────────
type Kind = 'pago' | 'fundador' | 'demo'
type Cycle = 'monthly' | 'annual'
const readInitial = () => {
  const acc = props.detail.account
  return {
  kind: (acc?.kind ?? 'pago') as Kind,
  override: acc?.priceOverride != null ? String(acc.priceOverride) : '',
  cycle: (acc?.billingCycle ?? 'monthly') as Cycle,
  secondSite: acc?.secondSite ?? false,
  fee: acc?.installationFee != null ? String(acc.installationFee) : '',
  feePaidAt: acc?.installationPaidAt ?? '',
  cutDay: acc?.cutDay ?? 5,
  contactName: acc?.contactName ?? '',
  contactPhone: acc?.contactPhone ?? '',
  notes: acc?.notes ?? ''
  }
}
const initial = reactive(readInitial())
const f = reactive(readInitial())

// Tras guardar, la página recarga el bar: lo guardado pasa a ser la línea base y «Guardar» se apaga
watch(
  () => props.detail.account,
  () => {
    Object.assign(initial, readInitial())
    Object.assign(f, readInitial())
  }
)
watch(
  () => props.detail.modules,
  (m) => Object.assign(modules, m)
)

const list = computed(() => listMonthly(modules, props.detail.prices))
const effective = computed(() =>
  monthlyFor({ kind: f.kind, priceOverride: parsePesos(f.override), secondSite: f.secondSite }, modules, props.detail.prices)
)
const charge = computed(() => chargeAmount({ billingCycle: f.cycle }, effective.value))

const cutInvalid = computed(() => !Number.isInteger(Number(f.cutDay)) || Number(f.cutDay) < 1 || Number(f.cutDay) > 28)

/** Solo viaja lo que cambió: la auditoría registra los campos tocados */
const patch = computed(() => {
  const p: Record<string, unknown> = {}
  if (f.kind !== initial.kind) p.kind = f.kind
  if (f.override !== initial.override) p.priceOverride = parsePesos(f.override)
  if (f.cycle !== initial.cycle) p.billingCycle = f.cycle
  if (f.secondSite !== initial.secondSite) p.secondSite = f.secondSite
  if (f.fee !== initial.fee) p.installationFee = parsePesos(f.fee)
  if (f.feePaidAt !== initial.feePaidAt) p.installationPaidAt = f.feePaidAt || null
  if (Number(f.cutDay) !== initial.cutDay) p.cutDay = Number(f.cutDay)
  if (f.contactName !== initial.contactName) p.contactName = f.contactName.trim() || null
  if (f.contactPhone !== initial.contactPhone) p.contactPhone = f.contactPhone.trim() || null
  if (f.notes !== initial.notes) p.notes = f.notes.trim() || null
  return p
})
const accAction = usePlatformAction()
const saveAccount = () =>
  accAction.run(async () => {
    await api(`/api/platform/tenants/${props.detail.slug}/account`, { method: 'PATCH', body: patch.value })
    emit('saved')
  }, 'Plan y cobro guardados.')

const KINDS: { v: Kind; label: string }[] = [
  { v: 'pago', label: 'Pago' },
  { v: 'fundador', label: 'Fundador' },
  { v: 'demo', label: 'Demo' }
]
</script>

<template>
  <div>
    <section class="pf-card" aria-labelledby="pf-mod">
      <div class="pf-card__head"><h2 id="pf-mod" class="pf-h2">Módulos</h2><span class="pf-hint">Solo tú los cambias. El bar los ve en solo lectura.</span></div>
      <div class="pf-grid">
        <label class="pf-switch"><input v-model="modules.cashier" type="checkbox">Caja</label>
        <label class="pf-switch"><input v-model="modules.qrOrdering" type="checkbox">Pedido QR</label>
        <label class="pf-switch"><input v-model="modules.publicMenu" type="checkbox">Carta pública</label>
      </div>
      <div class="pf-actions" style="margin-top: 1rem">
        <button type="button" class="pf-btn" :disabled="mods.busy.value || !modsChanged.length" @click="saveModules">{{ mods.busy.value ? 'Guardando…' : 'Guardar módulos' }}</button>
        <span class="pf-hint">Plan: <strong>{{ PLAN_LABEL[planOf(modules)] }}</strong>. El cambio se cobra desde el mes siguiente.</span>
      </div>
      <p class="pf-ok" role="status" style="margin-top: 0.5rem">{{ mods.notice.value }}</p>
      <p class="pf-err" role="alert">{{ mods.error.value }}</p>
    </section>

    <form class="pf-card" aria-labelledby="pf-cuenta" novalidate @submit.prevent="saveAccount">
      <div class="pf-card__head"><h2 id="pf-cuenta" class="pf-h2">Cuenta y cobro</h2></div>

      <div class="pf-kpis">
        <div class="pf-kpi"><span class="or-label pf-muted">Precio de lista</span><div class="pf-kpi__v">{{ pesos(list) }}</div></div>
        <div class="pf-kpi"><span class="or-label pf-muted">{{ f.kind === 'demo' ? 'Mensualidad (demo)' : parsePesos(f.override) != null ? 'Precio pactado' : 'Mensualidad' }}</span><div class="pf-kpi__v">{{ pesos(effective) }}</div></div>
        <div class="pf-kpi"><span class="or-label pf-muted">Cada cobro</span><div class="pf-kpi__v">{{ pesos(charge) }}</div></div>
      </div>

      <div class="pf-stack">
        <div class="pf-grid">
          <fieldset class="pf-seg">
            <legend>Tipo de cuenta</legend>
            <div class="pf-seg__opts"><label v-for="k in KINDS" :key="k.v"><input v-model="f.kind" type="radio" name="kind" :value="k.v">{{ k.label }}</label></div>
          </fieldset>
          <fieldset class="pf-seg">
            <legend>Ciclo de pago</legend>
            <div class="pf-seg__opts">
              <label><input v-model="f.cycle" type="radio" name="cycle" value="monthly">Mensual</label>
              <label><input v-model="f.cycle" type="radio" name="cycle" value="annual">Anual (10 mensualidades)</label>
            </div>
          </fieldset>
        </div>

        <div class="pf-grid">
          <div class="pf-field">
            <label for="pf-override">Precio pactado al mes (opcional)</label>
            <input id="pf-override" v-model="f.override" class="pf-input pf-input--mono" inputmode="numeric" placeholder="Ej.: 150000" autocomplete="off" aria-describedby="pf-override-h">
            <p id="pf-override-h" class="pf-hint">Si lo llenas, reemplaza el precio de lista. Vacío = lista.</p>
          </div>
          <div class="pf-field">
            <label for="pf-cut">Día de corte (1 a 28)</label>
            <input id="pf-cut" v-model.number="f.cutDay" class="pf-input pf-input--mono" type="number" min="1" max="28" inputmode="numeric" :aria-invalid="cutInvalid ? true : undefined" aria-describedby="pf-cut-e">
            <p id="pf-cut-e" class="pf-err">{{ cutInvalid ? 'Escribe un día entre 1 y 28.' : '' }}</p>
          </div>
        </div>

        <label class="pf-switch"><input v-model="f.secondSite" type="checkbox">Segunda sede del mismo dueño (20 % menos sobre la lista)</label>

        <div class="pf-grid">
          <div class="pf-field">
            <label for="pf-fee">Instalación (monto)</label>
            <input id="pf-fee" v-model="f.fee" class="pf-input pf-input--mono" inputmode="numeric" placeholder="Ej.: 1000000" autocomplete="off">
          </div>
          <div class="pf-field">
            <label for="pf-feedate">Instalación pagada el</label>
            <input id="pf-feedate" v-model="f.feePaidAt" class="pf-input" type="date">
          </div>
        </div>

        <div class="pf-grid">
          <div class="pf-field">
            <label for="pf-cname">Contacto (nombre)</label>
            <input id="pf-cname" v-model="f.contactName" class="pf-input" autocomplete="off" maxlength="120">
          </div>
          <div class="pf-field">
            <label for="pf-cphone">WhatsApp del contacto</label>
            <input id="pf-cphone" v-model="f.contactPhone" class="pf-input pf-input--mono" type="tel" inputmode="tel" autocomplete="off" maxlength="40" placeholder="3001234567">
          </div>
        </div>
        <div class="pf-field">
          <label for="pf-notes">Notas</label>
          <textarea id="pf-notes" v-model="f.notes" class="pf-textarea" maxlength="1000" />
        </div>

        <div class="pf-actions">
          <button type="submit" class="pf-btn" :disabled="accAction.busy.value || cutInvalid || !Object.keys(patch).length">{{ accAction.busy.value ? 'Guardando…' : 'Guardar cuenta' }}</button>
          <span v-if="!Object.keys(patch).length" class="pf-hint">Sin cambios por guardar.</span>
        </div>
        <p class="pf-ok" role="status">{{ accAction.notice.value }}</p>
        <p class="pf-err" role="alert">{{ accAction.error.value }}</p>
      </div>
    </form>
  </div>
</template>
