<script setup lang="ts">
/**
 * Dar de alta un bar (alta asistida). Crea el bar SIN usuarios, su cuenta y un enlace de activación de 48 h
 * para que el dueño cree su PIN. El enlace se muestra una sola vez.
 */
import type { PlatformCreated, PlatformPrices, PlatformTenant } from '~~/shared/types/api'

definePageMeta({ layout: 'plataforma', middleware: 'platform' })
useProductSurface('Dar de alta un bar')

const { api } = usePlatformApi()
const platformMe = usePlatformMe()
const { data: prices } = await useAsyncData('pf-prices', () => api<PlatformPrices>('/api/platform/prices'))

// Aviso (no bloqueo) de que ya hay un fundador: el listado trae tipo y nombre, nunca filas de negocio
const { data: tenants } = await useAsyncData('pf-tenants-founder', () => api<PlatformTenant[]>('/api/platform/tenants'))
const founder = computed(() => tenants.value?.find((t) => t.kind === 'fundador') ?? null)

const f = reactive({
  name: '',
  slug: '',
  stations: 'ambas' as 'barra' | 'cocina' | 'ambas',
  tables: 8,
  cashier: false,
  qrOrdering: false,
  publicMenu: true,
  kind: 'pago' as 'pago' | 'fundador' | 'demo',
  override: '',
  cycle: 'monthly' as 'monthly' | 'annual',
  secondSite: false,
  fee: '',
  cutDay: 5,
  freeMonths: 2,
  contactName: '',
  contactPhone: '',
  notes: ''
})

// ── Identificador: se sugiere del nombre hasta que lo editas a mano ─────────
const slugTouched = ref(false)
watch(
  () => f.name,
  (n) => {
    if (!slugTouched.value) f.slug = barSlug(n)
  }
)
type SlugState = { kind: 'idle' } | { kind: 'checking' } | { kind: 'ok' } | { kind: 'taken'; suggestion?: string } | { kind: 'invalid' } | { kind: 'error' }
const slugState = ref<SlugState>({ kind: 'idle' })
let timer: ReturnType<typeof setTimeout> | undefined
let seq = 0
watch(
  () => f.slug,
  (s) => {
    clearTimeout(timer)
    if (!s) return void (slugState.value = { kind: 'idle' })
    if (!SLUG_PATTERN.test(s)) return void (slugState.value = { kind: 'invalid' })
    slugState.value = { kind: 'checking' }
    const mine = ++seq
    timer = setTimeout(async () => {
      try {
        const r = await api<{ available: boolean; suggestion?: string }>('/api/platform/tenants/slug-available', { query: { slug: s } })
        if (mine !== seq) return
        slugState.value = r.available ? { kind: 'ok' } : { kind: 'taken', suggestion: r.suggestion }
      } catch {
        if (mine === seq) slugState.value = { kind: 'error' }
      }
    }, 350)
  }
)
onBeforeUnmount(() => clearTimeout(timer))
const slugMsg = computed(() => {
  const s = slugState.value
  if (s.kind === 'invalid') return 'Usa minúsculas, números y guiones (2 a 41 caracteres).'
  if (s.kind === 'taken') return 'Ese identificador ya lo tiene otro bar.'
  if (s.kind === 'error') return 'No se pudo verificar el identificador. Se vuelve a comprobar al crear.'
  return ''
})
const useSuggestion = (s: string) => {
  slugTouched.value = true
  f.slug = s
}

// ── Precio en vivo ──────────────────────────────────────────────
const modules = computed(() => ({ cashier: f.cashier, qrOrdering: f.qrOrdering }))
const list = computed(() => (prices.value ? listMonthly(modules.value, prices.value.current) : 0))
const monthly = computed(() =>
  prices.value ? monthlyFor({ kind: f.kind, priceOverride: parsePesos(f.override), secondSite: f.secondSite }, modules.value, prices.value.current) : 0
)
const perCharge = computed(() => chargeAmount({ billingCycle: f.cycle }, monthly.value))
const feePlaceholder = computed(() => (prices.value ? String(prices.value.current.installation) : ''))

const overrideErr = computed(() => pesosError(f.override))
const feeErr = computed(() => pesosError(f.fee))
const freeInvalid = computed(() => !Number.isInteger(f.freeMonths) || f.freeMonths < 0 || f.freeMonths > 12)
// Fundador 3 meses, el resto 2; si ya lo cambiaste a mano, no se pisa
const freeTouched = ref(false)
watch(() => f.kind, (k) => { if (!freeTouched.value) f.freeMonths = defaultFreeMonths(k) })
const cutInvalid = computed(() => !Number.isInteger(f.cutDay) || f.cutDay < 1 || f.cutDay > 28)
const tablesInvalid = computed(() => !Number.isInteger(f.tables) || f.tables < 1 || f.tables > 200)
const valid = computed(() => f.name.trim().length > 0 && SLUG_PATTERN.test(f.slug) && slugState.value.kind !== 'taken' && !cutInvalid.value && !freeInvalid.value && !tablesInvalid.value && !overrideErr.value && !feeErr.value)

// ── Crear ───────────────────────────────────────────────────────
const act = usePlatformAction()
const created = ref<{ res: PlatformCreated; url: string; name: string; phone: string; contact: string } | null>(null)
async function create() {
  if (!valid.value) return
  const r = await act.run(() =>
    api<PlatformCreated>('/api/platform/tenants', {
      method: 'POST',
      body: {
        slug: f.slug,
        name: f.name.trim(),
        stations: f.stations,
        tables: f.tables,
        modules: { cashier: f.cashier, qrOrdering: f.qrOrdering, publicMenu: f.publicMenu },
        account: {
          kind: f.kind,
          priceOverride: parsePesos(f.override),
          billingCycle: f.cycle,
          secondSite: f.secondSite,
          installationFee: parsePesos(f.fee),
          cutDay: f.cutDay,
          freeMonths: f.freeMonths,
          contactName: f.contactName.trim() || null,
          contactPhone: f.contactPhone.trim() || null,
          notes: f.notes.trim() || null
        }
      }
    })
  )
  if (r) {
    created.value = { res: r, url: rebaseUrl(r.activationUrl, window.location.origin), name: f.name.trim(), phone: f.contactPhone, contact: f.contactName }
    window.scrollTo({ top: 0 })
  }
}
const message = computed(() => (created.value ? activationMessage({ contactName: created.value.contact, senderName: platformMe.value?.user.name, barName: created.value.name, url: created.value.url }) : ''))

function another() {
  created.value = null
  slugTouched.value = false
  freeTouched.value = false
  Object.assign(f, { name: '', slug: '', tables: 8, cashier: false, qrOrdering: false, publicMenu: true, kind: 'pago', override: '', cycle: 'monthly', secondSite: false, fee: '', cutDay: 5, freeMonths: 2, contactName: '', contactPhone: '', notes: '' })
}
</script>

<template>
  <div>
    <NuxtLink to="/plataforma" class="pf-back"><Icon name="lucide:arrow-left" aria-hidden="true" />Bares</NuxtLink>

    <!-- Resultado: el enlace sale una sola vez -->
    <template v-if="created">
      <div class="pf-head" style="margin-top: 0.5rem">
        <div>
          <h1 class="pf-title or-display">{{ created.name }} ya está dado de alta</h1>
          <p class="pf-sub">Falta que su dueño abra el enlace y cree su PIN.</p>
        </div>
      </div>
      <div class="pf-stack" style="max-width: 720px">
        <div class="pf-notice pf-notice--warn" role="status"><span><strong>Este enlace no se vuelve a mostrar.</strong> Cópialo o envíalo ahora. Vence en 48 horas; si se pierde o se vence, genera uno nuevo en Soporte.</span></div>
        <PlataformaSecret label="Enlace de activación" :value="created.url" :whatsapp="whatsappUrl(created.phone, message)" />
        <p v-if="!created.phone" class="pf-hint">No guardaste WhatsApp del contacto: el botón abre WhatsApp para que elijas a quién enviarlo.</p>
        <div class="pf-actions">
          <NuxtLink :to="`/plataforma/bares/${created.res.slug}`" class="pf-btn">Ir al bar</NuxtLink>
          <button type="button" class="pf-btn pf-btn--secondary" @click="another">Dar de alta otro</button>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="pf-head" style="margin-top: 0.5rem">
        <div>
          <h1 class="pf-title or-display">Dar de alta un bar</h1>
          <p class="pf-sub">Creas el bar y le llega un enlace a su dueño para activar su PIN.</p>
        </div>
      </div>

      <form class="pf-stack" style="max-width: 880px" novalidate @submit.prevent="create">
        <section class="pf-card" aria-labelledby="pf-w-bar">
          <div class="pf-card__head"><h2 id="pf-w-bar" class="pf-h2">El bar</h2></div>
          <div class="pf-stack">
            <div class="pf-grid">
              <div class="pf-field">
                <label for="pf-name">Nombre del bar</label>
                <input id="pf-name" v-model="f.name" class="pf-input" maxlength="80" autocomplete="off" required>
              </div>
              <div class="pf-field">
                <label for="pf-slug">Identificador</label>
                <input id="pf-slug" v-model="f.slug" class="pf-input pf-input--mono" maxlength="41" autocomplete="off" autocapitalize="off" spellcheck="false" :aria-invalid="slugMsg && slugState.kind !== 'error' ? true : undefined" aria-describedby="pf-slug-h" @input="slugTouched = true">
                <p id="pf-slug-h" class="pf-hint" aria-live="polite">
                  <template v-if="slugState.kind === 'checking'">Comprobando…</template>
                  <span v-else-if="slugState.kind === 'ok'" class="pf-ok">Disponible: la carta quedará en /m/{{ f.slug }}</span>
                  <span v-else-if="slugMsg" class="pf-err">{{ slugMsg }}</span>
                  <template v-else>Va en la dirección de la carta. Se sugiere del nombre.</template>
                  <button v-if="slugState.kind === 'taken' && slugState.suggestion" type="button" class="pf-link" style="margin-left: 0.5rem" @click="useSuggestion(slugState.suggestion)">Usar {{ slugState.suggestion }}</button>
                </p>
              </div>
            </div>
            <div class="pf-grid">
              <fieldset class="pf-seg">
                <legend>Pantallas</legend>
                <div class="pf-seg__opts">
                  <label><input v-model="f.stations" type="radio" name="stations" value="barra">Barra</label>
                  <label><input v-model="f.stations" type="radio" name="stations" value="cocina">Cocina</label>
                  <label><input v-model="f.stations" type="radio" name="stations" value="ambas">Barra y cocina</label>
                </div>
              </fieldset>
              <div class="pf-field">
                <label for="pf-tables">Mesas</label>
                <input id="pf-tables" v-model.number="f.tables" class="pf-input pf-input--mono" type="number" min="1" max="200" inputmode="numeric" :aria-invalid="tablesInvalid ? true : undefined" aria-describedby="pf-tables-e">
                <p id="pf-tables-e" class="pf-err">{{ tablesInvalid ? 'Entre 1 y 200 mesas.' : '' }}</p>
              </div>
            </div>
          </div>
        </section>

        <section class="pf-card" aria-labelledby="pf-w-plan">
          <div class="pf-card__head"><h2 id="pf-w-plan" class="pf-h2">Plan y cobro</h2></div>
          <div class="pf-stack">
            <div class="pf-grid">
              <label class="pf-switch"><input v-model="f.cashier" type="checkbox">Caja</label>
              <label class="pf-switch"><input v-model="f.qrOrdering" type="checkbox">Pedido QR</label>
              <label class="pf-switch"><input v-model="f.publicMenu" type="checkbox">Carta pública</label>
            </div>
            <div class="pf-grid">
              <fieldset class="pf-seg">
                <legend>Tipo de cuenta</legend>
                <div class="pf-seg__opts">
                  <label><input v-model="f.kind" type="radio" name="kind" value="pago">Pago</label>
                  <label><input v-model="f.kind" type="radio" name="kind" value="fundador">Fundador</label>
                  <label><input v-model="f.kind" type="radio" name="kind" value="demo">Demo</label>
                </div>
                <p v-if="f.kind === 'fundador' && founder" class="pf-notice pf-notice--warn" role="status">Ya hay un fundador: {{ founder.name }}</p>
              </fieldset>
              <fieldset class="pf-seg">
                <legend>Ciclo de pago</legend>
                <div class="pf-seg__opts">
                  <label><input v-model="f.cycle" type="radio" name="cycle" value="monthly">Mensual</label>
                  <label><input v-model="f.cycle" type="radio" name="cycle" value="annual">Anual (10 mensualidades)</label>
                </div>
              </fieldset>
            </div>
            <label class="pf-switch"><input v-model="f.secondSite" type="checkbox">Segunda sede del mismo dueño (20 % menos sobre la lista)</label>
            <div class="pf-grid">
              <div class="pf-field">
                <label for="pf-override">Precio pactado al mes (opcional)</label>
                <input id="pf-override" v-model="f.override" class="pf-input pf-input--mono" inputmode="numeric" autocomplete="off" placeholder="Vacío = precio de lista" :aria-invalid="!!overrideErr" :aria-describedby="overrideErr ? 'pf-override-e' : undefined">
                <p v-if="overrideErr" id="pf-override-e" class="pf-err" role="alert">{{ overrideErr }}</p>
              </div>
              <div class="pf-field">
                <label for="pf-fee">Instalación (monto)</label>
                <input id="pf-fee" v-model="f.fee" class="pf-input pf-input--mono" inputmode="numeric" autocomplete="off" :placeholder="feePlaceholder" :aria-invalid="!!feeErr" :aria-describedby="feeErr ? 'pf-fee-e' : undefined">
                <p v-if="feeErr" id="pf-fee-e" class="pf-err" role="alert">{{ feeErr }}</p>
              </div>
              <div class="pf-field">
                <label for="pf-cut">Día de corte (1 a 28)</label>
                <input id="pf-cut" v-model.number="f.cutDay" class="pf-input pf-input--mono" type="number" min="1" max="28" inputmode="numeric" :aria-invalid="cutInvalid ? true : undefined" aria-describedby="pf-cut-e">
                <p id="pf-cut-e" class="pf-err">{{ cutInvalid ? 'Escribe un día entre 1 y 28.' : '' }}</p>
              </div>
              <div class="pf-field">
                <label for="pf-free">Meses gratis (0 a 12)</label>
                <input id="pf-free" v-model.number="f.freeMonths" class="pf-input pf-input--mono" type="number" min="0" max="12" inputmode="numeric" :aria-invalid="freeInvalid ? true : undefined" aria-describedby="pf-free-h" @input="freeTouched = true">
                <p id="pf-free-h" :class="freeInvalid ? 'pf-err' : 'pf-hint'">{{ freeInvalid ? 'Escribe un número entre 0 y 12.' : `Cobra desde el primer corte después de la activación + ${f.freeMonths} ${f.freeMonths === 1 ? 'mes' : 'meses'}.` }}</p>
              </div>
            </div>

            <div class="pf-kpis" style="margin-bottom: 0" aria-live="polite">
              <div class="pf-kpi"><span class="or-label pf-muted">Precio de lista</span><div class="pf-kpi__v">{{ pesos(list) }}</div></div>
              <div class="pf-kpi"><span class="or-label pf-muted">{{ f.kind === 'demo' ? 'Mensualidad (demo)' : parsePesos(f.override) != null ? 'Precio pactado' : 'Mensualidad' }}</span><div class="pf-kpi__v">{{ pesos(monthly) }}</div></div>
              <div class="pf-kpi"><span class="or-label pf-muted">Cada cobro</span><div class="pf-kpi__v">{{ pesos(perCharge) }}</div></div>
            </div>
          </div>
        </section>

        <section class="pf-card" aria-labelledby="pf-w-con">
          <div class="pf-card__head"><h2 id="pf-w-con" class="pf-h2">Contacto</h2></div>
          <div class="pf-stack">
            <div class="pf-grid">
              <div class="pf-field">
                <label for="pf-cname">Nombre del dueño</label>
                <input id="pf-cname" v-model="f.contactName" class="pf-input" maxlength="120" autocomplete="off">
              </div>
              <div class="pf-field">
                <label for="pf-cphone">WhatsApp</label>
                <input id="pf-cphone" v-model="f.contactPhone" class="pf-input pf-input--mono" type="tel" inputmode="tel" maxlength="40" autocomplete="off" placeholder="3001234567">
              </div>
            </div>
            <div class="pf-field">
              <label for="pf-notes">Notas</label>
              <textarea id="pf-notes" v-model="f.notes" class="pf-textarea" maxlength="1000" />
            </div>
          </div>
        </section>

        <p class="pf-err" role="alert">{{ act.error.value }}</p>
        <div class="pf-actions">
          <button type="submit" class="pf-btn" :disabled="!valid || act.busy.value">{{ act.busy.value ? 'Creando…' : 'Dar de alta' }}</button>
          <NuxtLink to="/plataforma" class="pf-btn pf-btn--secondary">Cancelar</NuxtLink>
          <span v-if="!valid && !act.busy.value" class="pf-hint">{{ !f.name.trim() ? 'Falta el nombre del bar.' : slugState.kind === 'taken' ? 'Cambia el identificador.' : '' }}</span>
        </div>
      </form>
    </template>
  </div>
</template>
