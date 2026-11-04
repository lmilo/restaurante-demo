<script setup lang="ts">
/**
 * Pantalla de «dispositivo no autorizado»: sin lista del personal, solo el código de
 * 6 dígitos que da el admin (Admin › Dispositivos) y un nombre opcional para el aparato.
 * Lo usan /login (aparato sin cookie `device`) y /autorizar (cuando el QR falla).
 */
const props = defineProps<{ initialCode?: string; initialError?: string | null; tenant?: string }>()
const emit = defineEmits<{ enrolled: [device: { id: string; name: string }] }>()

const { api, toApiError } = useApi()
const code = ref((props.initialCode ?? '').replace(/\D/g, '').slice(0, 6))
const name = ref('')
const error = ref<string | null>(props.initialError ?? null)
const busy = ref(false)

const ready = computed(() => /^\d{6}$/.test(code.value))

async function submit() {
  if (!ready.value || busy.value) {
    if (!ready.value) error.value = 'El código tiene 6 dígitos.'
    return
  }
  busy.value = true
  error.value = null
  try {
    const r = await api('/api/auth/device', { method: 'POST', body: { code: code.value, name: name.value.trim() || undefined, tenant: props.tenant }, toast: false })
    emit('enrolled', r.device)
  } catch (e) {
    const err = toApiError(e)
    error.value =
      err.code === 'too_many_attempts'
        ? `Demasiados códigos errados desde esta red. Espera ${waitLabel(Number(err.data.retryAfterSeconds ?? 60))} y vuelve a intentar.`
        : err.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="rounded-card border border-line bg-surface p-5 shadow-md md:p-8" aria-labelledby="enroll-title">
    <div class="flex flex-col items-center gap-3 text-center">
      <span class="inline-flex size-16 items-center justify-center rounded-pill bg-info-bg text-info-fg">
        <Icon name="lucide:shield-alert" class="size-8" aria-hidden="true" />
      </span>
      <h1 id="enroll-title" class="text-2xl font-extrabold leading-tight md:text-[28px]">Este dispositivo no está autorizado</h1>
      <p class="max-w-[42ch] text-[15px] text-ink-muted">
        Para ver el equipo y entrar con PIN, pídele al administrador un código de autorización
        (Admin › Dispositivos) o escanea el QR que te muestre.
      </p>
    </div>

    <form class="mt-6 flex flex-col gap-5" novalidate @submit.prevent="submit">
      <UiField label="Código de autorización" hint="6 dígitos. Vence a los 10 minutos y sirve una sola vez." :error="error">
        <AuthCodeInput v-model="code" data-demo="codigo-dispositivo" @update:model-value="error = null" />
      </UiField>
      <UiField label="Nombre de este dispositivo (opcional)" hint="Así lo verá el administrador. Si lo dejas vacío, usa el que él puso.">
        <UiInput v-model="name" maxlength="60" placeholder="Ej.: Tablet de la barra" autocomplete="off" />
      </UiField>
      <UiButton type="submit" size="lg" block icon="shield-check" :loading="busy" loading-text="Autorizando…">Autorizar dispositivo</UiButton>
    </form>
  </section>
</template>
