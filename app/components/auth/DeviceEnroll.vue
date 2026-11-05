<script setup lang="ts">
/**
 * Pantalla de «dispositivo no autorizado»: sin lista del personal, solo el código de
 * 6 dígitos que da el admin (Admin › Dispositivos) y un nombre opcional para el aparato.
 * Lo usan /login (aparato sin cookie `device`) y /autorizar (cuando el QR falla).
 */
/**
 * `variant="producto"` es la tarjeta de tiquete de Otra Ronda (login sin bar resuelto): va dentro de un
 * contenedor data-surface="producto" y usa solo tokens --or-*. El valor por defecto es la del bar (/autorizar).
 */
const props = withDefaults(defineProps<{ initialCode?: string; initialError?: string | null; tenant?: string; variant?: 'bar' | 'producto'; barName?: string }>(), { variant: 'bar' })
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
  <div v-if="variant === 'producto'" class="or-card-wrap">
    <section class="or-tiquete or-enroll" aria-labelledby="enroll-title">
      <h1 id="enroll-title" class="or-label or-enroll__title">Autoriza este equipo</h1>
      <hr class="or-corte">
      <p class="or-enroll__lead">
        Escribe el código que te dieron en el bar.
        <template v-if="barName"> Así este equipo queda autorizado en <strong>{{ barName }}</strong>.</template>
      </p>
      <form class="or-enroll__form" novalidate @submit.prevent="submit">
        <div class="or-enroll__field">
          <label for="or-code" class="or-label or-enroll__label">Código de 6 dígitos</label>
          <input
            id="or-code"
            v-model="code"
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="7"
            placeholder="······"
            class="or-enroll__code or-mono"
            :aria-invalid="error ? true : undefined"
            aria-describedby="or-code-hint or-code-error"
            @input="code = code.replace(/\D/g, '').slice(0, 6); error = null"
          >
          <p id="or-code-hint" class="or-enroll__hint">Vence a los 10 minutos y sirve una sola vez.</p>
          <p v-if="error" id="or-code-error" class="or-enroll__error" role="alert">{{ error }}</p>
        </div>
        <div class="or-enroll__field">
          <label for="or-name" class="or-label or-enroll__label">Nombre del equipo (opcional)</label>
          <input id="or-name" v-model="name" type="text" maxlength="60" autocomplete="off" placeholder="Ej.: Tablet de la barra" class="or-enroll__input">
        </div>
        <button type="submit" class="or-enroll__btn" :disabled="busy">{{ busy ? 'Autorizando…' : 'Autorizar' }}</button>
      </form>
    </section>
  </div>

  <section v-else class="rounded-card border border-line bg-surface p-5 shadow-md md:p-8" aria-labelledby="enroll-title">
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

<style scoped>
/* Tarjeta de tiquete del producto: solo tokens --or-* (el contenedor padre lleva data-surface="producto") */
.or-card-wrap {
  /* La máscara del borde rasgado recorta box-shadow: la sombra va en el envoltorio */
  filter: drop-shadow(0 10px 14px rgb(24 24 27 / 0.14));
}
.or-enroll {
  padding-block-start: 1.5rem;
  padding-inline: 1.5rem;
  --or-diente-alto: 5px;
}
.or-enroll__title {
  margin: 0 0 0.875rem;
  font-size: var(--or-text-label);
  color: var(--or-fg);
}
.or-enroll__lead {
  margin: 1rem 0 1.25rem;
  font-size: 1rem;
  line-height: 1.5;
  color: var(--or-fg-2);
}
.or-enroll__form {
  display: flex;
  flex-direction: column;
  gap: 1.125rem;
}
.or-enroll__field {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}
.or-enroll__label {
  color: var(--or-fg-muted);
}
.or-enroll__code,
.or-enroll__input {
  width: 100%;
  background: var(--or-blanco);
  color: var(--or-tinta);
  border: 1.5px solid var(--or-control-border);
  border-radius: var(--or-radius-md);
}
.or-enroll__code {
  height: 4rem;
  text-align: center;
  font-size: 28px;
  font-weight: 600;
  letter-spacing: 0.3em;
  padding-left: 0.3em;
  font-variant-numeric: tabular-nums;
}
.or-enroll__input {
  height: 3rem;
  padding: 0 0.75rem;
  font-size: 1rem;
}
.or-enroll__code::placeholder,
.or-enroll__input::placeholder {
  color: var(--or-gris);
}
.or-enroll__code:focus-visible,
.or-enroll__input:focus-visible {
  outline: 2px solid var(--or-accent);
  outline-offset: 1px;
  border-color: var(--or-accent);
}
.or-enroll__code[aria-invalid='true'] {
  border-color: var(--or-error);
}
.or-enroll__hint {
  margin: 0;
  font-size: 0.875rem;
  color: var(--or-fg-muted);
}
.or-enroll__error {
  margin: 0;
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--or-error);
}
.or-enroll__btn {
  height: 3rem;
  border: 0;
  border-radius: var(--or-radius-md);
  background: var(--or-accent);
  color: var(--or-on-accent);
  font-size: 1rem;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 120ms ease-out, transform 80ms ease-out;
}
.or-enroll__btn:hover:not(:disabled) {
  background: var(--or-accent-hover);
}
.or-enroll__btn:active:not(:disabled) {
  transform: scale(0.99);
}
.or-enroll__btn:disabled {
  cursor: progress;
  opacity: 0.8;
}
</style>
