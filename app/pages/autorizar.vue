<script setup lang="ts">
/**
 * Destino del QR de «Autorizar nuevo» (Admin › Dispositivos): /autorizar?code=123456.
 * Canjea el código apenas carga (en el cliente: la cookie `device` la pone esta respuesta)
 * y lleva al login. Si el código falla, deja el formulario con el código y el motivo.
 */
definePageMeta({ layout: false })
useHead({ title: 'Autorizar dispositivo', meta: [{ name: 'robots', content: 'noindex' }, { name: 'referrer', content: 'no-referrer' }] })

const route = useRoute()
const router = useRouter()
const { api, toApiError } = useApi()

const tenantSlug = typeof route.query.tenant === 'string' && route.query.tenant ? route.query.tenant : undefined
const initialCode = typeof route.query.code === 'string' ? route.query.code.replace(/\D/g, '').slice(0, 6) : ''
const state = ref<'working' | 'done' | 'form'>(initialCode.length === 6 ? 'working' : 'form')
const error = ref<string | null>(null)
const device = ref<{ id: string; name: string } | null>(null)

function done(d: { id: string; name: string }) {
  device.value = d
  state.value = 'done'
  setTimeout(() => navigateTo('/login', { replace: true }), 1600)
}

onMounted(async () => {
  // El código no se queda en el historial ni en la barra de direcciones
  if (route.query.code !== undefined) void router.replace({ query: tenantSlug ? { tenant: tenantSlug } : {} })
  if (state.value !== 'working') return
  try {
    const r = await api('/api/auth/device', { method: 'POST', body: { code: initialCode, tenant: tenantSlug }, toast: false })
    done(r.device)
  } catch (e) {
    const err = toApiError(e)
    error.value = err.code === 'too_many_attempts' ? `Demasiados códigos errados desde esta red. Espera ${waitLabel(Number(err.data.retryAfterSeconds ?? 60))}.` : err.message
    state.value = 'form'
  }
})
</script>

<template>
  <div class="flex min-h-dvh flex-col items-center justify-center bg-bg px-4 py-8">
    <div class="w-full max-w-[460px]">
      <header class="mb-6 flex justify-center">
        <UiBrandLogo class="h-11 md:h-12" />
      </header>

      <section v-if="state === 'working'" class="flex flex-col items-center gap-4 rounded-card border border-line bg-surface p-8 text-center shadow-md" aria-live="polite">
        <UiSpinner :size="32" class="text-action" />
        <p class="text-lg font-extrabold">Autorizando este dispositivo…</p>
      </section>

      <section v-else-if="state === 'done'" class="flex flex-col items-center gap-3 rounded-card border border-line bg-surface p-8 text-center shadow-md" aria-live="polite">
        <span class="inline-flex size-16 items-center justify-center rounded-pill bg-success-bg text-success-fg">
          <Icon name="lucide:shield-check" class="size-8" aria-hidden="true" />
        </span>
        <h1 class="text-2xl font-extrabold">Dispositivo autorizado</h1>
        <p class="text-[15px] text-ink-muted">Quedó como <strong class="text-ink">{{ device?.name }}</strong>. Te llevamos a la pantalla para entrar con tu PIN.</p>
        <UiButton to="/login" icon="log-in" class="mt-2">Ir a entrar</UiButton>
      </section>

      <AuthDeviceEnroll v-else :initial-code="initialCode" :initial-error="error" :tenant="tenantSlug" @enrolled="done" />
    </div>
  </div>
</template>
