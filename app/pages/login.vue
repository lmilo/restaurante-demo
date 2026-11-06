<script setup lang="ts">
import type { StaffMember } from '~~/shared/types/api'

definePageMeta({ layout: false })

const route = useRoute()
const session = useSession()
/** `/login?tenant=<slug>` para entrar a un restaurante concreto; sin él, el último donde entró este navegador */
const tenantSlug = typeof route.query.tenant === 'string' && route.query.tenant ? route.query.tenant : undefined
const { api } = useApi()
const tenantBrand = useTenantBrand()

/**
 * La lista del personal solo llega a un dispositivo autorizado EN ESE restaurante (cookie `device_<tenant>`).
 * Sin él, la API responde 403 device_not_enrolled con el `tenant` que hay que autorizar y aquí se muestra
 * la pantalla para autorizarlo; nunca se cae en otro restaurante.
 */
const { data: access, status: staffStatus, refresh: refreshAccess } = await useAsyncData('login-staff', async () => {
  let result: { enrolled: boolean; slug: string | null; device: { name: string } | null; users: StaffMember[] }
  try {
    const r = await api('/api/auth/staff', { query: { tenant: tenantSlug }, toast: false })
    result = { enrolled: true, slug: r.tenant.slug, device: r.device, users: r.users }
  } catch (e) {
    const err = toApiError(e)
    if (err.code !== 'device_not_enrolled') throw err
    result = { enrolled: false, slug: typeof err.data.tenant === 'string' ? err.data.tenant : (tenantSlug ?? null), device: null, users: [] }
  }
  // El logo y el nombre de la pantalla son los del restaurante al que se va a entrar
  // Sin `?tenant=` y sin equipo autorizado no hay bar resuelto: pantalla neutra de Otra Ronda, no la marca del bar por defecto
  if (result.enrolled || tenantSlug) {
    try {
      const b = await api('/api/public/brand', { query: { tenant: result.slug ?? undefined }, toast: false })
      tenantBrand.setBrand(b.brand)
    } catch {
      // Slug inexistente o sin marca: neutra
      tenantBrand.clear()
    }
  } else {
    tenantBrand.clear()
  }
  return result
})
/** Restaurante resuelto por el servidor para esta pantalla */
const activeSlug = computed(() => access.value?.slug ?? tenantSlug)

/** Otros restaurantes donde este navegador ya está autorizado (solo en el cliente: no hace falta en SSR) */
const { data: others } = useLazyAsyncData('login-restaurants', async () => {
  try {
    const r = await api('/api/auth/restaurants', { toast: false })
    return r.restaurants
  } catch {
    return []
  }
}, { server: false, default: () => [] })
const otherRestaurants = computed(() => others.value.filter((r) => r.slug !== activeSlug.value))
const showOthers = ref(false)
const enrolled = computed(() => access.value?.enrolled !== false)
// Sin bar resuelto manda Otra Ronda (favicon y título del producto); con bar, el de siempre
useHead(() => (enrolled.value ? { title: 'Entrar' } : {}))
useProductSurface(() => (enrolled.value ? null : 'Autoriza este equipo'))
const users = computed(() => access.value?.users ?? [])
const deviceName = computed(() => access.value?.device?.name ?? null)

async function onEnrolled() {
  await refreshAccess()
}

const PIN_LENGTH = 4
const selected = ref<StaffMember | null>(null)
const pin = ref('')
const error = ref<string | null>(null)
const submitting = ref(false)
const lockedUntil = ref<number | null>(null)
/** Quién quedó frenado y por qué llave: por persona en este aparato (el admin lo desbloquea) o por red */
const lockInfo = ref<{ scope: string; name: string; userId: string | null } | null>(null)
const now = useNow()

const lockLeft = computed(() => (lockedUntil.value ? Math.max(0, Math.ceil((lockedUntil.value - now.value) / 1000)) : 0))
const locked = computed(() => lockLeft.value > 0)
watch(locked, (isLocked, was) => {
  if (was && !isLocked) {
    lockedUntil.value = null
    lockInfo.value = null
    error.value = null
  }
})

const lockMessage = computed(() => {
  if (!locked.value || !lockInfo.value) return error.value
  const wait = waitLabel(lockLeft.value)
  return lockInfo.value.scope === 'ip'
    ? `Demasiados intentos desde esta red. Espera ${wait} para volver a intentar.`
    : `Demasiados intentos para ${lockInfo.value.name} en este dispositivo. Espera ${wait} o pide al admin que lo desbloquee.`
})

function lock(seconds: number, scope: string) {
  lockedUntil.value = Date.now() + seconds * 1000
  lockInfo.value = { scope, name: selected.value ? displayName(selected.value.name) : '', userId: selected.value?.id ?? null }
}

/** "Andrea (admin)" → "Andrea": el rol ya va en su propia línea */
function displayName(name: string) {
  return name.replace(/\s*\([^)]*\)\s*$/, '')
}

function choose(user: StaffMember) {
  // El freno es por persona en este aparato: otra persona no hereda la espera
  if (lockInfo.value?.scope === 'user_device' && lockInfo.value.userId !== user.id) {
    lockedUntil.value = null
    lockInfo.value = null
  }
  selected.value = user
  pin.value = ''
  error.value = null
  nextTick(() => document.getElementById('pin-pad')?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus())
}

function changeUser() {
  selected.value = null
  pin.value = ''
  error.value = null
}

function safeNext(): string | null {
  const next = route.query.next
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !/^\/login(?:[/?#]|$)/.test(next) ? next : null
}

async function submit() {
  if (!selected.value || pin.value.length !== PIN_LENGTH || submitting.value || locked.value) return
  submitting.value = true
  error.value = null
  try {
    const user = await session.login(pin.value, selected.value.id, activeSlug.value ?? undefined)
    await navigateTo(safeNext() ?? homeFor(user.role), { replace: true })
  } catch (e) {
    const err = toApiError(e)
    pin.value = ''
    if (err.code === 'device_not_enrolled' || err.code === 'device_revoked') {
      // Revocaron el aparato mientras estaba en el teclado: vuelve a la pantalla de autorizar
      selected.value = null
      await refreshAccess()
    } else if (err.code === 'invalid_pin') {
      const left = Number(err.data.attemptsLeft ?? NaN)
      if (left === 0) {
        // El primer bloqueo por persona y aparato dura 30 s (docs/API.md §2)
        lock(30, 'user_device')
        error.value = 'Ese PIN no es.'
      } else if (left > 0) {
        error.value = `Ese PIN no es. Te ${left === 1 ? 'queda 1 intento' : `quedan ${left} intentos`}.`
      } else {
        error.value = 'Ese PIN no es. Inténtalo otra vez.'
      }
    } else if (err.code === 'too_many_attempts') {
      lock(Number(err.data.retryAfterSeconds ?? 60), String(err.data.scope ?? 'user_device'))
      error.value = 'Demasiados intentos seguidos.'
    } else {
      error.value = err.message
    }
  } finally {
    submitting.value = false
  }
}

function press(digit: string) {
  if (locked.value || submitting.value || pin.value.length >= PIN_LENGTH) return
  error.value = null
  pin.value += digit
  if (pin.value.length === PIN_LENGTH) void submit()
}
function backspace() {
  if (submitting.value) return
  pin.value = pin.value.slice(0, -1)
}

// Teclado físico (caja y admin en escritorio): dígitos, borrar, Esc para cambiar de persona
function onKey(e: KeyboardEvent) {
  if (!selected.value || e.metaKey || e.ctrlKey || e.altKey) return
  if (/^\d$/.test(e.key)) {
    e.preventDefault()
    press(e.key)
  } else if (e.key === 'Backspace') {
    e.preventDefault()
    backspace()
  } else if (e.key === 'Escape') {
    changeUser()
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9']
const lockLabel = computed(() => `${Math.floor(lockLeft.value / 60)}:${String(lockLeft.value % 60).padStart(2, '0')}`)
</script>

<template>
  <!-- Sin bar resuelto (equipo sin autorizar): superficie del producto, tokens --or-* -->
  <div v-if="!enrolled" data-surface="producto" class="or-login">
    <div class="or-login__col">
      <header class="or-login__logo">
        <img src="/otra-ronda/logo.svg" alt="Otra Ronda" height="32" class="h-8 w-auto">
      </header>
      <AuthDeviceEnroll variant="producto" :tenant="activeSlug ?? undefined" :bar-name="tenantBrand.name.value" @enrolled="onEnrolled" />
      <ul v-if="otherRestaurants.length" class="or-login__others" role="list">
        <li v-for="r in otherRestaurants" :key="r.slug">
          <a :href="`/login?tenant=${encodeURIComponent(r.slug)}`">Entrar a {{ r.name }}</a>
        </li>
      </ul>
      <p class="or-login__made or-mono">Hecho en Medellín</p>
    </div>
  </div>

  <!-- Con bar resuelto: manda el bar y Otra Ronda firma al pie -->
  <div v-else class="flex min-h-dvh flex-col items-center justify-center bg-bg px-4 py-8">
    <div class="w-full max-w-[400px] md:max-w-[920px]">
      <header class="mb-6 flex flex-col items-center gap-3 text-center md:mb-8">
        <UiBrandLogo class="h-11 md:h-12" />
        <p class="text-[15px] font-semibold text-ink-muted">Elige tu nombre y escribe tu PIN de 4 dígitos</p>
        <p v-if="tenantBrand.name.value" class="text-sm text-ink-muted" data-test="login-restaurante">Vas a entrar a <span class="font-bold text-ink">{{ tenantBrand.name.value }}</span></p>
      </header>

      <UiBanner
        v-if="session.loggedIn.value && session.user.value"
        tone="info"
        icon="user-round"
        class="mb-4"
        :title="`Entraste como ${displayName(session.user.value.name)}`"
        description="Toca aquí para seguir, o elige otra persona abajo."
        :to="session.home.value"
      />

      <div class="overflow-hidden rounded-card border border-line bg-surface shadow-md md:grid md:grid-cols-[1fr_1.05fr]">
        <!-- Paso 1: quién eres (en escritorio siempre visible a la izquierda) -->
        <section :class="['p-4 md:border-r md:border-line md:p-6', selected && 'hidden md:block']" aria-labelledby="who">
          <h1 id="who" class="mb-4 text-2xl font-extrabold">¿Quién eres?</h1>
          <div v-if="staffStatus === 'pending'" class="grid grid-cols-2 gap-3 md:grid-cols-1">
            <UiSkeleton v-for="n in 5" :key="n" class="h-[72px]" />
          </div>
          <UiEmptyState
            v-else-if="!users.length"
            icon="users"
            title="No hay usuarios activos."
            description="Pídele al administrador que cree tu usuario con PIN."
          />
          <ul v-else class="grid grid-cols-2 gap-3 md:grid-cols-1" role="list">
            <li v-for="u in users" :key="u.id">
              <button
                type="button"
                :aria-pressed="selected?.id === u.id"
                :class="[
                  'flex min-h-[72px] w-full items-center gap-3 rounded-control border-[1.5px] p-3 text-left',
                  'transition-[background-color,border-color,box-shadow] duration-(--dur-fast) ease-out',
                  'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] active:scale-[.99]',
                  selected?.id === u.id
                    ? 'border-action bg-[var(--hawai-50)] shadow-[inset_0_0_0_1px_var(--action)] dark:bg-surface-2'
                    : 'border-line-strong bg-surface hover:bg-surface-2'
                ]"
                @click="choose(u)"
              >
                <span
                  :class="[
                    'inline-flex size-11 shrink-0 items-center justify-center rounded-pill text-[15px] font-black',
                    selected?.id === u.id ? 'bg-action text-on-action' : 'bg-surface-2 text-ink'
                  ]"
                  aria-hidden="true"
                >{{ initialsOf(u.name) }}</span>
                <span class="min-w-0">
                  <span class="block truncate text-[17px] font-bold leading-tight">{{ displayName(u.name) }}</span>
                  <span class="block text-sm font-semibold text-ink-muted">{{ ROLE_LABEL[u.role] }}</span>
                </span>
              </button>
            </li>
          </ul>
        </section>

        <!-- Paso 2: PIN -->
        <section :class="['flex flex-col p-4 md:justify-center md:p-8', !selected && 'hidden md:flex']" aria-labelledby="pin-title">
          <template v-if="selected">
            <!-- El nombre elegido, grande: quien teclea ve de un vistazo si tocó a la persona correcta -->
            <div class="mb-5 flex flex-col gap-3">
              <UiButton variant="ghost" icon="chevron-left" class="self-start md:hidden" @click="changeUser">Cambiar persona</UiButton>
              <div class="flex items-center gap-4 rounded-control border-[1.5px] border-action bg-[var(--hawai-50)] p-3 pr-4 dark:bg-surface-2 md:justify-center">
                <span class="inline-flex size-14 shrink-0 items-center justify-center rounded-pill bg-action text-xl font-black text-on-action" aria-hidden="true">{{ initialsOf(selected.name) }}</span>
                <div class="min-w-0">
                  <p class="text-sm font-semibold text-ink-muted">{{ ROLE_LABEL[selected.role] }} · escribe tu PIN</p>
                  <h2 id="pin-title" class="selected-name truncate font-extrabold leading-none" data-demo="pin-nombre">{{ displayName(selected.name) }}</h2>
                </div>
              </div>
            </div>

            <div class="flex flex-col items-center gap-3">
              <div class="flex items-center gap-4" aria-hidden="true">
                <span
                  v-for="i in PIN_LENGTH"
                  :key="i"
                  :class="[
                    'size-4 rounded-pill border-2 transition-[background-color,border-color] duration-(--dur-fast)',
                    error ? 'border-danger' : 'border-line-strong',
                    i <= pin.length && (error ? 'bg-danger' : 'border-action bg-action')
                  ]"
                />
              </div>
              <p class="sr-only" aria-live="polite">{{ pin.length }} de {{ PIN_LENGTH }} dígitos</p>
              <div class="flex min-h-12 items-center justify-center text-center" role="alert">
                <p v-if="submitting" class="inline-flex items-center gap-2 font-bold text-ink-muted"><UiSpinner /> Entrando…</p>
                <p v-else-if="locked" class="inline-flex max-w-[36ch] items-start gap-2 text-[15px] font-bold text-danger-fg">
                  <Icon name="lucide:lock" class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                  <span>{{ lockMessage }}<span v-if="!lockInfo" class="tabular whitespace-nowrap"> ({{ lockLabel }})</span></span>
                </p>
                <p v-else-if="error" class="inline-flex items-start gap-2 text-[15px] font-bold text-danger-fg">
                  <Icon name="lucide:circle-alert" class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                  {{ error }}
                </p>
              </div>
            </div>

            <div id="pin-pad" class="mx-auto mt-2 grid w-full max-w-[340px] grid-cols-3 gap-3" role="group" aria-label="Teclado del PIN">
              <button
                v-for="k in KEYS"
                :key="k"
                type="button"
                class="pin-key"
                :disabled="locked || submitting"
                @click="press(k)"
              >
                {{ k }}
              </button>
              <span aria-hidden="true" />
              <button type="button" class="pin-key" :disabled="locked || submitting" @click="press('0')">0</button>
              <button type="button" class="pin-key pin-key--action" :disabled="!pin.length || submitting" aria-label="Borrar un dígito" @click="backspace">
                <Icon name="lucide:delete" class="size-7" aria-hidden="true" />
              </button>
            </div>
          </template>

          <div v-else class="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center">
            <span class="inline-flex size-14 items-center justify-center rounded-pill bg-surface-2 text-ink-muted">
              <Icon name="lucide:lock" class="size-7" aria-hidden="true" />
            </span>
            <p id="pin-title" class="text-lg font-extrabold">Elige tu nombre</p>
            <p class="max-w-[28ch] text-[15px] text-ink-muted">Después escribe tu PIN. Con teclado también funciona.</p>
          </div>
        </section>
      </div>

      <p class="mt-6 text-center text-sm text-ink-muted">¿Olvidaste tu PIN? Pídele al administrador que te asigne uno nuevo.</p>
      <p v-if="deviceName" class="mt-2 flex items-center justify-center gap-1.5 text-sm text-ink-muted">
        <Icon name="lucide:monitor-smartphone" class="size-4" aria-hidden="true" />
        Dispositivo autorizado: <span class="font-bold text-ink">{{ deviceName }}</span>
      </p>
      <div v-if="otherRestaurants.length" class="mt-2 text-center text-sm">
        <button type="button" class="font-semibold text-action underline underline-offset-2" :aria-expanded="showOthers" @click="showOthers = !showOthers">Cambiar de restaurante</button>
        <ul v-if="showOthers" class="mt-2 flex flex-col items-center gap-1" role="list">
          <li v-for="r in otherRestaurants" :key="r.slug">
            <a :href="`/login?tenant=${encodeURIComponent(r.slug)}`" class="font-bold text-ink hover:underline">{{ r.name }}</a>
          </li>
        </ul>
      </div>
      <ProductoFirma class="mt-8" />
    </div>
  </div>
</template>

<style scoped>
/* Login sin bar: solo tokens --or-* (el contenedor lleva data-surface="producto") */
.or-login {
  display: flex;
  min-height: 100dvh;
  align-items: center;
  justify-content: center;
  padding: 2rem 1rem;
  background: var(--or-bg-2);
}
.or-login__col {
  width: 100%;
  max-width: 400px;
}
.or-login__logo {
  display: flex;
  justify-content: center;
  margin-bottom: 2rem;
}
.or-login__others {
  margin: 1.25rem 0 0;
  padding: 0;
  list-style: none;
  text-align: center;
}
.or-login__others a {
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--or-accent);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.or-login__made {
  margin: 1.5rem 0 0;
  text-align: center;
  font-size: 12px;
  color: var(--or-fg-muted);
}
.selected-name {
  font-size: clamp(28px, 7vw, 36px);
}
.pin-key {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 72px;
  border-radius: var(--control-radius);
  border: 1.5px solid var(--line);
  background: var(--surface-2);
  color: var(--ink);
  font-size: 30px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  transition:
    background-color var(--dur-fast) var(--ease-out),
    transform var(--dur-instant) var(--ease-out);
}
.pin-key:hover:not(:disabled) {
  background: color-mix(in oklch, var(--surface-2), var(--ink) 6%);
}
.pin-key:active:not(:disabled) {
  transform: scale(0.97);
}
.pin-key:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}
.pin-key:disabled {
  color: var(--ink-muted);
  cursor: not-allowed;
}
.pin-key--action {
  background: transparent;
  border-color: transparent;
}
@media (min-width: 768px) {
  .pin-key {
    height: 68px;
  }
}
</style>
