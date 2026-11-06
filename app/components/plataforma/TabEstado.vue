<script setup lang="ts">
/**
 * Estado del bar. Pasar a Pausado corta el servicio (solo deja cobrar y cerrar lo abierto), por eso pide
 * escribir el identificador y un motivo. «Debe» y «Al día» piden solo el motivo. Todo queda en el rastro.
 */
import type { PlatformTenantDetail } from '~~/shared/types/api'

const props = defineProps<{ detail: PlatformTenantDetail }>()
const emit = defineEmits<{ saved: [] }>()
const { api } = usePlatformApi()

type Target = 'active' | 'past_due' | 'suspended'
const COPY: Record<Target, { title: string; button: string; blurb: string }> = {
  active: { title: 'Volver a Al día', button: 'Volver a Al día', blurb: 'El bar vuelve a operar normal y se quita el aviso de pago pendiente.' },
  past_due: { title: 'Marcar Debe', button: 'Marcar Debe', blurb: 'El bar sigue operando; su administrador ve el aviso «Tienes un pago pendiente con Otra Ronda».' },
  suspended: { title: 'Pausar el bar', button: 'Pausar el bar', blurb: 'Se bloquea lo que vende: crear órdenes, abrir mesas, el pedido QR y la carta pública. Solo se puede cobrar y cerrar lo que ya estaba abierto; el admin del bar sigue pudiendo configurar.' }
}

const DONE: Record<Target, string> = {
  active: 'Listo: el bar quedó Al día.',
  past_due: 'Listo: el bar quedó en Debe.',
  suspended: 'Listo: el bar quedó Pausado.'
}

const open = ref(false)
const heading = ref<HTMLElement | null>(null)
const target = ref<Target>('past_due')
const reason = ref('')
const confirmSlug = ref('')
const act = usePlatformAction()

function ask(t: Target) {
  target.value = t
  reason.value = ''
  confirmSlug.value = ''
  act.error.value = null
  open.value = true
}
const needsSlug = computed(() => target.value === 'suspended')
const valid = computed(() => reason.value.trim().length >= 3 && (!needsSlug.value || confirmSlug.value.trim() === props.detail.slug))

async function submit() {
  const ok = await act.run(async () => {
    await api(`/api/platform/tenants/${props.detail.slug}/status`, {
      method: 'POST',
      body: { status: target.value, reason: reason.value.trim(), confirmSlug: needsSlug.value ? confirmSlug.value.trim() : undefined }
    })
    return true
  })
  if (ok) {
    open.value = false
    act.notice.value = DONE[target.value]
    emit('saved')
    // El botón que abrió el diálogo cambia con el estado nuevo y el foco caería en <body>: va al encabezado de la tarjeta
    await nextTick()
    heading.value?.focus()
  }
}

const STATUS_LABEL: Record<string, string> = { active: 'Al día', past_due: 'Debe', suspended: 'Pausado' }
const history = computed(() =>
  props.detail.audit
    .filter((a) => a.action === 'tenant.status_changed')
    .map((a) => {
      const d = a.detail as { from?: string; to?: string; reason?: string }
      return { id: a.id, at: a.at, from: STATUS_LABEL[d.from ?? ''] ?? d.from, to: STATUS_LABEL[d.to ?? ''] ?? d.to, reason: d.reason ?? '' }
    })
)
const current = computed(() => props.detail.status as Target)
</script>

<template>
  <div>
    <section class="pf-card" aria-labelledby="pf-estado">
      <div class="pf-card__head">
        <h2 id="pf-estado" ref="heading" class="pf-h2" tabindex="-1">Estado de cobro</h2>
        <PlataformaStatusChip :status="detail.status" />
      </div>
      <p v-if="detail.kind === 'demo'" class="pf-hint" style="margin-bottom: 1rem">Es una cuenta demo: no genera cobros. El estado igual se puede cambiar.</p>
      <div class="pf-actions">
        <button v-if="current !== 'active'" type="button" class="pf-btn" @click="ask('active')"><Icon name="lucide:circle-check" aria-hidden="true" />Volver a Al día</button>
        <button v-if="current === 'active'" type="button" class="pf-btn pf-btn--secondary" @click="ask('past_due')">Marcar Debe</button>
        <button v-if="current !== 'suspended'" type="button" class="pf-btn pf-btn--secondary" @click="ask('suspended')"><Icon name="lucide:pause" aria-hidden="true" />Pausar el bar</button>
      </div>
      <p class="pf-ok" role="status" style="margin-top: 0.75rem">{{ act.notice.value }}</p>
    </section>

    <section class="pf-card" aria-labelledby="pf-hist">
      <div class="pf-card__head"><h2 id="pf-hist" class="pf-h2">Cambios de estado</h2></div>
      <p v-if="!history.length" class="pf-muted">Este bar no ha cambiado de estado.</p>
      <div v-else class="pf-tablewrap">
        <table class="pf-table">
          <caption>Cambios de estado</caption>
          <thead><tr><th scope="col">Fecha</th><th scope="col">De</th><th scope="col">A</th><th scope="col">Motivo</th></tr></thead>
          <tbody>
            <tr v-for="h in history" :key="h.id">
              <td class="is-nowrap">{{ fechaCorta(h.at.slice(0, 10)) }}</td>
              <td>{{ h.from }}</td>
              <td>{{ h.to }}</td>
              <td>{{ h.reason }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <PlataformaDialog v-model:open="open" :busy="act.busy.value" :title="COPY[target].title" :description="COPY[target].blurb">
      <form class="pf-stack" novalidate @submit.prevent="valid && submit()">
        <div class="pf-field">
          <label for="pf-reason">Motivo (queda en el rastro)</label>
          <textarea id="pf-reason" v-model="reason" class="pf-textarea" maxlength="300" placeholder="Ej.: pagó la mensualidad por Bre-B" />
        </div>
        <div v-if="needsSlug" class="pf-field">
          <label for="pf-confirm">Escribe <strong class="pf-mono">{{ detail.slug }}</strong> para confirmar</label>
          <input id="pf-confirm" v-model="confirmSlug" class="pf-input pf-input--mono" autocomplete="off" autocapitalize="off" spellcheck="false">
        </div>
        <p class="pf-err" role="alert">{{ act.error.value }}</p>
        <div class="pf-dialog__foot" style="margin-top: 0">
          <button type="button" class="pf-btn pf-btn--secondary" @click="open = false">Cancelar</button>
          <button type="submit" class="pf-btn" :class="{ 'pf-btn--danger': needsSlug }" :disabled="!valid || act.busy.value">{{ act.busy.value ? 'Guardando…' : COPY[target].button }}</button>
        </div>
      </form>
    </PlataformaDialog>
  </div>
</template>
