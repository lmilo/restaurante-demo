<script setup lang="ts">
/**
 * Entrada del panel del proveedor: correo y contraseña, y después el segundo factor:
 *  · primera vez (`enroll`): QR del authenticator + clave manual, se confirma con un código y salen
 *    UNA sola vez los códigos de recuperación;
 *  · siguientes (`verify`): código de la app, o un código de recuperación.
 * Sin sesión del bar, sin marca de ningún bar: superficie del producto.
 */
import type { PlatformMe } from '~~/shared/types/api'

definePageMeta({ layout: false })
useProductSurface('Entrar al panel')
useHead({ meta: [{ name: 'robots', content: 'noindex' }] })

type Step = 'password' | 'enroll' | 'verify' | 'recovery'
const route = useRoute()
const { api, me } = usePlatformApi()

const step = ref<Step>('password')
const email = ref('')
const password = ref('')
const code = ref('')
const recoveryCode = ref('')
const useRecovery = ref(false)
const busy = ref(false)
const error = ref<string | null>(null)
const qr = ref<{ path: string; size: number } | null>(null)
const secret = ref('')
const recoveryCodes = ref<string[]>([])
const saved = ref(false)

const nextPath = computed(() => {
  const n = route.query.next
  return typeof n === 'string' && n.startsWith('/plataforma') && !n.startsWith('/plataforma/entrar') ? n : '/plataforma'
})

async function finish() {
  me.value = (await api('/api/platform/auth/me')) as PlatformMe
  await navigateTo(nextPath.value)
}

async function startEnroll() {
  const r = await api<{ otpauthUri: string; secret: string }>('/api/platform/auth/totp/setup', { method: 'POST' })
  secret.value = r.secret
  qr.value = qrPath(r.otpauthUri)
  step.value = 'enroll'
}

// Si ya hay sesión a medias (o completa), se retoma donde quedó
onMounted(async () => {
  try {
    const m = (await api('/api/platform/auth/me')) as PlatformMe
    if (m.mfa) return finish()
    if (m.enrolled) step.value = 'verify'
    else await startEnroll()
  } catch {
    // Sin sesión: se queda en el formulario de contraseña
  }
})

async function run(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = null
  try {
    await fn()
  } catch (e) {
    error.value = platformErrorText(e)
  } finally {
    busy.value = false
  }
}

const submitPassword = () =>
  run(async () => {
    const r = await api<{ next: 'enroll' | 'verify' }>('/api/platform/auth/login', { method: 'POST', body: { email: email.value.trim(), password: password.value } })
    password.value = ''
    if (r.next === 'enroll') await startEnroll()
    else step.value = 'verify'
  })

const submitConfirm = () =>
  run(async () => {
    const r = await api<{ recoveryCodes: string[] }>('/api/platform/auth/totp/confirm', { method: 'POST', body: { code: code.value } })
    code.value = ''
    recoveryCodes.value = r.recoveryCodes ?? []
    secret.value = ''
    step.value = 'recovery'
  })

const submitVerify = () =>
  run(async () => {
    const body = useRecovery.value ? { recoveryCode: recoveryCode.value.trim() } : { code: code.value }
    await api('/api/platform/auth/totp/verify', { method: 'POST', body })
    code.value = ''
    recoveryCode.value = ''
    await finish()
  })

async function otherAccount() {
  try {
    await api('/api/platform/auth/logout', { method: 'POST' })
  } catch {
    // ya vencida
  }
  me.value = null
  step.value = 'password'
  error.value = null
  code.value = ''
}

// maxlength=7 (no 6) a propósito: deja pegar «123 456»; digits() quita el espacio y recorta a 6
const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6)
const codesText = computed(() => recoveryCodes.value.join('\n'))
</script>

<template>
  <div data-surface="producto">
    <main class="pf-root pf-auth">
      <img class="pf-auth__logo" src="/otra-ronda/logo.svg" alt="Otra Ronda">

      <div class="pf-auth__wrap">
        <section class="or-tiquete pf-auth__card" aria-labelledby="pf-auth-title">
          <!-- 1. Correo y contraseña -->
          <template v-if="step === 'password'">
            <h1 id="pf-auth-title" class="or-label">Panel del proveedor</h1>
            <hr class="or-corte" style="margin: 0.875rem 0 1rem">
            <form class="pf-stack" novalidate @submit.prevent="submitPassword">
              <div class="pf-field">
                <label for="pf-email">Correo</label>
                <input id="pf-email" v-model="email" class="pf-input" type="email" autocomplete="username" inputmode="email" required :aria-invalid="error ? true : undefined" aria-describedby="pf-error">
              </div>
              <div class="pf-field">
                <label for="pf-pass">Contraseña</label>
                <input id="pf-pass" v-model="password" class="pf-input" type="password" autocomplete="current-password" required :aria-invalid="error ? true : undefined" aria-describedby="pf-error">
              </div>
              <p id="pf-error" class="pf-err" role="alert">{{ error }}</p>
              <button type="submit" class="pf-btn pf-btn--block" :disabled="busy || !email || !password">{{ busy ? 'Entrando…' : 'Entrar' }}</button>
            </form>
          </template>

          <!-- 2a. Primera vez: enrolar el segundo factor -->
          <template v-else-if="step === 'enroll'">
            <h1 id="pf-auth-title" class="or-label">Activa la verificación en dos pasos</h1>
            <hr class="or-corte" style="margin: 0.875rem 0 1rem">
            <form class="pf-stack" novalidate @submit.prevent="submitConfirm">
              <p>Escanea el QR con tu app de autenticación (Google Authenticator, Authy, 1Password…) y escribe el código de 6 dígitos que te muestre.</p>
              <svg v-if="qr" class="pf-qr" :viewBox="`-1 -1 ${qr.size + 2} ${qr.size + 2}`" role="img" aria-label="Código QR para tu app de autenticación" shape-rendering="crispEdges">
                <path :d="qr.path" fill="#18181B" />
              </svg>
              <details>
                <summary class="pf-link" style="cursor: pointer">¿No puedes escanear? Escribe la clave a mano</summary>
                <p class="pf-mono" style="margin-top: 0.5rem; overflow-wrap: anywhere; user-select: all">{{ secret }}</p>
              </details>
              <div class="pf-field">
                <label for="pf-code">Código de 6 dígitos</label>
                <input id="pf-code" v-model="code" class="pf-input pf-code-input" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="······" aria-describedby="pf-error" @input="code = digits(code)">
              </div>
              <p id="pf-error" class="pf-err" role="alert">{{ error }}</p>
              <button type="submit" class="pf-btn pf-btn--block" :disabled="busy || code.length !== 6">{{ busy ? 'Confirmando…' : 'Confirmar y entrar' }}</button>
              <button type="button" class="pf-link" @click="otherAccount">Usar otra cuenta</button>
            </form>
          </template>

          <!-- 2b. Códigos de recuperación: salen una sola vez -->
          <template v-else-if="step === 'recovery'">
            <h1 id="pf-auth-title" class="or-label">Guarda tus códigos de recuperación</h1>
            <hr class="or-corte" style="margin: 0.875rem 0 1rem">
            <div class="pf-stack">
              <p>Cada código sirve una sola vez si pierdes el teléfono. <strong>No se vuelven a mostrar.</strong> Guárdalos en un gestor de contraseñas.</p>
              <PlataformaSecret label="Códigos de recuperación" :value="codesText" copy-label="Copiar los códigos">
                <ul class="pf-codes"><li v-for="c in recoveryCodes" :key="c">{{ c }}</li></ul>
              </PlataformaSecret>
              <label class="pf-check">
                <input v-model="saved" type="checkbox">
                <span>Confirmo que los guardé</span>
              </label>
              <button type="button" class="pf-btn pf-btn--block" :disabled="!saved || busy" @click="run(finish)">Entrar al panel</button>
            </div>
          </template>

          <!-- 3. Siguientes entradas: código de la app o de recuperación -->
          <template v-else>
            <h1 id="pf-auth-title" class="or-label">Verificación en dos pasos</h1>
            <hr class="or-corte" style="margin: 0.875rem 0 1rem">
            <form class="pf-stack" novalidate @submit.prevent="submitVerify">
              <div v-if="!useRecovery" class="pf-field">
                <label for="pf-code">Código de tu app de autenticación</label>
                <input id="pf-code" v-model="code" class="pf-input pf-code-input" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="······" aria-describedby="pf-error" @input="code = digits(code)">
              </div>
              <div v-else class="pf-field">
                <label for="pf-rec">Código de recuperación</label>
                <input id="pf-rec" v-model="recoveryCode" class="pf-input pf-input--mono" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="pf-error">
                <p class="pf-hint">Cada código de recuperación sirve una sola vez.</p>
              </div>
              <p id="pf-error" class="pf-err" role="alert">{{ error }}</p>
              <button type="submit" class="pf-btn pf-btn--block" :disabled="busy || (useRecovery ? !recoveryCode.trim() : code.length !== 6)">{{ busy ? 'Verificando…' : 'Verificar' }}</button>
              <button type="button" class="pf-link" @click="useRecovery = !useRecovery; error = null">{{ useRecovery ? 'Usar el código de mi app' : 'Usar un código de recuperación' }}</button>
              <button type="button" class="pf-link" @click="otherAccount">Usar otra cuenta</button>
            </form>
          </template>
        </section>
      </div>

      <p class="pf-auth__foot">Hecho en Medellín</p>
    </main>
  </div>
</template>
