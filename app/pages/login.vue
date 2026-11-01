<script setup lang="ts">
import type { StaffMember } from '~~/shared/types/api'

definePageMeta({ layout: false })
useHead({ title: 'Entrar' })

const route = useRoute()
const session = useSession()
const { api } = useApi()

const { data: staff, status: staffStatus } = await useAsyncData('login-staff', () => api('/api/auth/staff', { toast: false }))
const users = computed(() => staff.value?.users ?? [])

const PIN_LENGTH = 4
const selected = ref<StaffMember | null>(null)
const pin = ref('')
const error = ref<string | null>(null)
const submitting = ref(false)
const lockedUntil = ref<number | null>(null)
const now = useNow()

const lockLeft = computed(() => (lockedUntil.value ? Math.max(0, Math.ceil((lockedUntil.value - now.value) / 1000)) : 0))
const locked = computed(() => lockLeft.value > 0)
watch(locked, (isLocked, was) => {
  if (was && !isLocked) {
    lockedUntil.value = null
    error.value = null
  }
})

/** "Andrea (admin)" → "Andrea": el rol ya va en su propia línea */
function displayName(name: string) {
  return name.replace(/\s*\([^)]*\)\s*$/, '')
}
function initials(name: string) {
  return displayName(name)
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

function choose(user: StaffMember) {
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
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && next !== '/login' ? next : null
}

async function submit() {
  if (!selected.value || pin.value.length !== PIN_LENGTH || submitting.value || locked.value) return
  submitting.value = true
  error.value = null
  try {
    const user = await session.login(pin.value, selected.value.id)
    await navigateTo(safeNext() ?? homeFor(user.role), { replace: true })
  } catch (e) {
    const err = toApiError(e)
    pin.value = ''
    if (err.code === 'invalid_pin') {
      const left = Number(err.data.attemptsLeft ?? NaN)
      if (left === 0) {
        lockedUntil.value = Date.now() + 60_000
        error.value = 'Ese PIN no es. Por seguridad, espera un minuto para volver a intentar.'
      } else if (left > 0) {
        error.value = `Ese PIN no es. Te ${left === 1 ? 'queda 1 intento' : `quedan ${left} intentos`}.`
      } else {
        error.value = 'Ese PIN no es. Inténtalo otra vez.'
      }
    } else if (err.code === 'too_many_attempts') {
      lockedUntil.value = Date.now() + Number(err.data.retryAfterSeconds ?? 60) * 1000
      error.value = 'Demasiados intentos seguidos. Espera para volver a intentar.'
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
  <div class="flex min-h-dvh flex-col items-center justify-center bg-bg px-4 py-8">
    <div class="w-full max-w-[400px] md:max-w-[920px]">
      <header class="mb-6 flex flex-col items-center gap-3 text-center md:mb-8">
        <UiBrandLogo class="h-11 md:h-12" />
        <p class="text-[15px] font-semibold text-ink-muted">Elige tu nombre y escribe tu PIN de 4 dígitos</p>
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
                    ? 'border-action bg-[var(--talavera-50)] shadow-[inset_0_0_0_1px_var(--action)] dark:bg-surface-2'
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
                >{{ initials(u.name) }}</span>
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
            <div class="mb-5 flex items-center justify-between gap-3 md:justify-center md:text-center">
              <div class="min-w-0">
                <p class="text-sm font-semibold text-ink-muted">{{ ROLE_LABEL[selected.role] }}</p>
                <h2 id="pin-title" class="truncate text-2xl font-extrabold">Hola, {{ displayName(selected.name) }}</h2>
              </div>
              <UiButton variant="ghost" icon="chevron-left" class="md:hidden" @click="changeUser">Cambiar</UiButton>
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
                <p v-else-if="locked" class="inline-flex items-center gap-2 text-[15px] font-bold text-danger-fg">
                  <Icon name="lucide:lock" class="size-5 shrink-0" aria-hidden="true" />
                  <span>{{ error }} <span class="tabular whitespace-nowrap">({{ lockLabel }})</span></span>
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
    </div>
  </div>
</template>

<style scoped>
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
