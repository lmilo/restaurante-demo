<script setup lang="ts">
/**
 * Activación del bar: la persona dueña abre el enlace que le mandó Otra Ronda, crea su PIN y su equipo
 * queda autorizado. Superficie del PRODUCTO (tokens --or-*), pública: la autoridad es el token.
 * No lleva `roles`, así que auth.global la deja pasar sin sesión ni equipo autorizado.
 */
definePageMeta({ layout: false })

const route = useRoute()
const token = String(route.params.token ?? '')
const { api, toApiError } = useApi()

type Peek = { state: 'ok'; tenantName: string; expiresAt: string } | { state: 'gone' } | { state: 'limit' } | { state: 'network' }

async function peek(): Promise<Peek> {
  try {
    const r = await api(`/api/public/activation/${encodeURIComponent(token)}`, { toast: false })
    return { state: 'ok', tenantName: r.tenantName, expiresAt: r.expiresAt }
  } catch (e) {
    const err = toApiError(e)
    if (err.status === 404 || err.status === 410) return { state: 'gone' }
    if (err.status === 429) return { state: 'limit' }
    return { state: 'network' }
  }
}
const { data: info, status, refresh } = await useAsyncData(`activation-${token}`, peek)
const view = computed<Peek | null>(() => info.value ?? null)
const loading = computed(() => status.value === 'pending' && !view.value)

useProductSurface(() => (view.value?.state === 'ok' ? `Activa ${view.value.tenantName}` : 'Activa tu bar'))
// El token no debe viajar en el Referer a nada de terceros
useHead({ meta: [{ name: 'referrer', content: 'no-referrer' }, { name: 'robots', content: 'noindex' }] })

const ownerName = ref('')
const pin = ref('')
const pin2 = ref('')
const deviceName = ref('')
const errors = reactive<{ ownerName?: string; pin?: string; pin2?: string; deviceName?: string; form?: string }>({})
const busy = ref(false)
// 429: la ventana la comparte toda la red; se dice cuánto esperar y el botón queda quieto hasta entonces
const waitUntil = ref(0)
const now = ref(Date.now())
const waiting = computed(() => waitUntil.value > now.value)
const waitMinutes = computed(() => Math.max(1, Math.ceil((waitUntil.value - now.value) / 60_000)))
let waitTimer: ReturnType<typeof setInterval> | undefined
function startWait(ms: number) {
  waitUntil.value = Date.now() + ms
  now.value = Date.now()
  clearInterval(waitTimer)
  waitTimer = setInterval(() => {
    now.value = Date.now()
    if (!waiting.value) {
      clearInterval(waitTimer)
      errors.form = undefined
    }
  }, 5000)
}
onBeforeUnmount(() => clearInterval(waitTimer))

// Sugerencia mientras la persona no haya escrito el nombre del equipo a su manera
const firstName = computed(() => ownerName.value.trim().split(/\s+/)[0] ?? '')
const suggested = computed(() => (firstName.value ? `Celular de ${firstName.value}` : 'Mi celular'))

function validate(): boolean {
  errors.ownerName = ownerName.value.trim().length < 2 ? 'Escribe tu nombre (mínimo 2 letras).' : undefined
  errors.pin = /^\d{4}$/.test(pin.value) ? undefined : 'El PIN tiene 4 dígitos.'
  errors.pin2 = !errors.pin && pin2.value !== pin.value ? 'Los dos PIN no coinciden.' : undefined
  errors.form = undefined
  return !errors.ownerName && !errors.pin && !errors.pin2
}

async function submit() {
  if (busy.value) return
  if (!validate()) {
    await nextTick()
    document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  busy.value = true
  errors.form = undefined
  try {
    const r = await api(`/api/public/activation/${encodeURIComponent(token)}`, {
      method: 'POST',
      body: { ownerName: ownerName.value.trim(), pin: pin.value, deviceName: (deviceName.value.trim() || suggested.value).slice(0, 40) },
      toast: false
    })
    // Recarga completa: la app del bar toma la sesión y las cookies nuevas desde cero
    await navigateTo(r.redirect, { external: true })
  } catch (e) {
    const err = toApiError(e)
    if (err.status === 410) info.value = { state: 'gone' }
    else if (err.status === 429) {
      const ms = Number(err.data?.retryAfterMs)
      if (ms > 0) startWait(ms)
      errors.form = ms > 0 ? `Demasiados intentos desde esta red. Vuelve a intentarlo en ${waitMinutes.value} ${waitMinutes.value === 1 ? 'minuto' : 'minutos'}.` : 'Demasiados intentos desde esta red. Espera unos minutos y vuelve a intentar.'
    }
    else if (err.status === 0 || err.code === 'network') errors.form = 'No hay conexión. Revisa tu internet y vuelve a intentar.'
    else errors.form = err.message
    busy.value = false
  }
}
</script>

<template>
  <div data-surface="producto" class="or-act">
    <div class="or-act__col">
      <header class="or-act__logo">
        <img src="/otra-ronda/logo.svg" alt="Otra Ronda" height="32" class="h-8 w-auto">
      </header>

      <div class="or-act__wrap">
        <section class="or-tiquete or-act__card" aria-labelledby="act-title" :aria-busy="loading">
          <template v-if="loading">
            <h1 id="act-title" class="or-label or-act__label">Activa tu bar</h1>
            <hr class="or-corte">
            <p class="or-act__lead" role="status">Revisando tu enlace…</p>
          </template>

          <template v-else-if="view?.state === 'gone'">
            <h1 id="act-title" class="or-label or-act__label">Enlace vencido</h1>
            <hr class="or-corte">
            <p class="or-act__lead">Este enlace ya no sirve. Pide uno nuevo a quien te lo envió.</p>
          </template>

          <template v-else-if="view?.state === 'limit'">
            <h1 id="act-title" class="or-label or-act__label">Muchos intentos</h1>
            <hr class="or-corte">
            <p class="or-act__lead">Hubo demasiados intentos desde esta red. Espera unos minutos y vuelve a abrir el enlace.</p>
            <button type="button" class="or-act__btn" @click="refresh()">Reintentar</button>
          </template>

          <template v-else-if="view?.state === 'network'">
            <h1 id="act-title" class="or-label or-act__label">Sin conexión</h1>
            <hr class="or-corte">
            <p class="or-act__lead">No pudimos revisar tu enlace. Revisa tu internet e inténtalo otra vez.</p>
            <button type="button" class="or-act__btn" @click="refresh()">Reintentar</button>
          </template>

          <template v-else-if="view?.state === 'ok'">
            <p class="or-label or-act__label">Activa tu bar</p>
            <h1 id="act-title" class="or-display or-act__title">Activa {{ view.tenantName }}</h1>
            <hr class="or-corte">
            <p class="or-act__lead">Crea tu PIN y este equipo queda autorizado como el primero de tu bar. Tú serás la persona administradora.</p>
            <form class="or-act__form" novalidate @submit.prevent="submit">
              <div class="or-act__field">
                <label for="act-name" class="or-label or-act__flabel">Tu nombre</label>
                <input id="act-name" v-model="ownerName" type="text" maxlength="60" autocomplete="name" class="or-act__input" :aria-invalid="errors.ownerName ? true : undefined" aria-describedby="act-name-err" @input="errors.ownerName = undefined">
                <p id="act-name-err" class="or-act__error" aria-live="polite">{{ errors.ownerName }}</p>
              </div>
              <div class="or-act__field">
                <label for="act-pin" class="or-label or-act__flabel">PIN de 4 dígitos</label>
                <input id="act-pin" v-model="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" class="or-act__input or-mono or-act__pin" :aria-invalid="errors.pin ? true : undefined" aria-describedby="act-pin-hint act-pin-err" @input="pin = pin.replace(/\D/g, '').slice(0, 4); errors.pin = undefined">
                <p id="act-pin-hint" class="or-act__hint">Con este PIN entras a tu bar. No lo compartas.</p>
                <p id="act-pin-err" class="or-act__error" aria-live="polite">{{ errors.pin }}</p>
              </div>
              <div class="or-act__field">
                <label for="act-pin2" class="or-label or-act__flabel">Repite el PIN</label>
                <input id="act-pin2" v-model="pin2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" class="or-act__input or-mono or-act__pin" :aria-invalid="errors.pin2 ? true : undefined" aria-describedby="act-pin2-err" @input="pin2 = pin2.replace(/\D/g, '').slice(0, 4); errors.pin2 = undefined">
                <p id="act-pin2-err" class="or-act__error" aria-live="polite">{{ errors.pin2 }}</p>
              </div>
              <div class="or-act__field">
                <label for="act-device" class="or-label or-act__flabel">Nombre de este equipo</label>
                <input id="act-device" v-model="deviceName" type="text" maxlength="40" autocomplete="off" :placeholder="suggested" class="or-act__input">
                <p class="or-act__hint">Si lo dejas vacío usamos «{{ suggested }}».</p>
              </div>
              <p v-if="errors.form" class="or-act__error or-act__error--form" role="alert">{{ errors.form }}</p>
              <button type="submit" class="or-act__btn" :disabled="busy || waiting">{{ busy ? 'Activando…' : 'Activar mi bar' }}</button>
            </form>
          </template>
        </section>
      </div>

      <p class="or-act__made or-mono">Hecho en Medellín</p>
    </div>
  </div>
</template>

<style scoped>
/* Superficie del producto: solo tokens --or-* (el contenedor lleva data-surface="producto") */
.or-act {
  display: flex;
  min-height: 100dvh;
  align-items: center;
  justify-content: center;
  padding: 2rem 1rem;
  background: var(--or-bg-2);
}
.or-act__col {
  width: 100%;
  max-width: 400px;
}
.or-act__logo {
  display: flex;
  justify-content: center;
  margin-bottom: 2rem;
}
.or-act__wrap {
  /* La máscara del borde rasgado recorta box-shadow: la sombra va en el envoltorio */
  filter: drop-shadow(0 10px 14px rgb(24 24 27 / 0.14));
}
.or-act__card {
  padding-block-start: 1.5rem;
  padding-inline: 1.5rem;
  --or-diente-alto: 5px;
}
.or-act__label {
  margin: 0 0 0.875rem;
  font-size: var(--or-text-label);
  color: var(--or-fg);
}
.or-act__title {
  margin: -0.25rem 0 0.875rem;
  font-size: 1.75rem;
  line-height: 1.15;
  overflow-wrap: anywhere;
}
h1.or-act__label {
  margin-bottom: 0.875rem;
}
.or-act__lead {
  margin: 1rem 0 1.25rem;
  font-size: 1rem;
  line-height: 1.5;
  color: var(--or-fg-2);
}
.or-act__form {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
}
.or-act__field {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}
.or-act__flabel {
  color: var(--or-fg-muted);
}
.or-act__input {
  width: 100%;
  height: 3rem;
  padding: 0 0.75rem;
  font-size: 1rem;
  background: var(--or-blanco);
  color: var(--or-tinta);
  border: 1.5px solid var(--or-control-border);
  border-radius: var(--or-radius-md);
}
.or-act__pin {
  font-size: 1.5rem;
  letter-spacing: 0.4em;
  font-variant-numeric: tabular-nums;
}
.or-act__input::placeholder {
  color: var(--or-gris);
}
.or-act__input:focus-visible {
  outline: 2px solid var(--or-accent);
  outline-offset: 1px;
  border-color: var(--or-accent);
}
.or-act__input[aria-invalid='true'] {
  border-color: var(--or-error);
}
.or-act__hint {
  margin: 0;
  font-size: 0.875rem;
  color: var(--or-fg-muted);
}
.or-act__error {
  margin: 0;
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--or-error);
}
.or-act__error:empty {
  display: none;
}
.or-act__error--form {
  margin-top: 0.25rem;
}
.or-act__btn {
  width: 100%;
  height: 3rem;
  margin-top: 0.25rem;
  border: 0;
  border-radius: var(--or-radius-md);
  background: var(--or-accent);
  color: var(--or-on-accent);
  font-size: 1rem;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 120ms ease-out, transform 80ms ease-out;
}
.or-act__btn:hover:not(:disabled) {
  background: var(--or-accent-hover);
}
.or-act__btn:active:not(:disabled) {
  transform: scale(0.99);
}
.or-act__btn:disabled {
  cursor: progress;
  opacity: 0.8;
}
.or-act__made {
  margin: 1.5rem 0 0;
  text-align: center;
  font-size: 12px;
  color: var(--or-fg-muted);
}
</style>
