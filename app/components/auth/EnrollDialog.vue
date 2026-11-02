<script setup lang="ts">
/**
 * «Autorizar nuevo» de Admin › Dispositivos. Paso 1: nombre del aparato. Paso 2: QR grande
 * con /autorizar?code=… y el código de 6 dígitos con cuenta regresiva (10 min). Consulta el
 * estado cada 2 s y se cierra sola cuando el aparato canjea el código.
 */
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ enrolled: [] }>()

const { api, toApiError } = useApi()
const now = useNow()

const name = ref('')
const nameError = ref<string | null>(null)
const busy = ref(false)
const code = ref<{ id: string; code: string; url: string; expiresAt: string } | null>(null)
const status = ref<'pending' | 'used' | 'expired'>('pending')
const deviceName = ref<string | null>(null)
const origin = ref('')

const leftS = computed(() => (code.value ? Math.max(0, Math.ceil((new Date(code.value.expiresAt).getTime() - now.value) / 1000)) : 0))
const leftLabel = computed(() => `${Math.floor(leftS.value / 60)}:${String(leftS.value % 60).padStart(2, '0')}`)
const expired = computed(() => status.value === 'expired' || (code.value !== null && leftS.value === 0 && status.value === 'pending'))
const fullUrl = computed(() => (code.value && origin.value ? `${origin.value}${code.value.url}` : ''))
const qr = computed(() => (fullUrl.value ? qrPath(fullUrl.value) : null))
/** «123 456»: dos grupos de 3 se dictan y se copian sin perderse */
const codeGroups = computed(() => (code.value ? [code.value.code.slice(0, 3), code.value.code.slice(3)] : []))

let timer: ReturnType<typeof setInterval> | null = null
function stopPolling() {
  if (timer) clearInterval(timer)
  timer = null
}

async function poll() {
  if (!code.value || status.value !== 'pending') return stopPolling()
  try {
    const r = await api(`/api/admin/devices/enroll-codes/${code.value.id}`, { toast: false })
    status.value = r.status
    if (r.status === 'used') {
      stopPolling()
      deviceName.value = r.device?.name ?? name.value
      emit('enrolled')
      setTimeout(() => (open.value = false), 1800)
    } else if (r.status === 'expired') {
      stopPolling()
    }
  } catch {
    // Un fallo de red suelto no corta el polling: el siguiente intento lo resuelve
  }
}

async function generate() {
  if (!name.value.trim()) {
    nameError.value = 'Ponle un nombre para reconocerlo en la lista.'
    return
  }
  busy.value = true
  nameError.value = null
  try {
    // Resultado en una const antes de asignar: la trampa de TS de docs/UI.md §6
    const r = await api('/api/admin/devices/enroll-codes', { method: 'POST', body: { name: name.value.trim() }, toast: false })
    code.value = r
    status.value = 'pending'
    deviceName.value = null
    stopPolling()
    timer = setInterval(poll, 2000)
  } catch (e) {
    nameError.value = toApiError(e).message
  } finally {
    busy.value = false
  }
}

function reset() {
  stopPolling()
  code.value = null
  status.value = 'pending'
  deviceName.value = null
  name.value = ''
  nameError.value = null
}

watch(open, (isOpen) => {
  if (isOpen) origin.value = window.location.origin
  else reset()
})
watch(expired, (isExpired) => isExpired && stopPolling())
onBeforeUnmount(stopPolling)
</script>

<template>
  <UiDialog v-model:open="open" title="Autorizar un dispositivo" :description="code ? undefined : 'Cada tablet, celular o computador se autoriza una vez. Después muestra el equipo y pide el PIN.'" :size="code ? 'lg' : 'md'">
    <!-- Paso 1: nombre -->
    <form v-if="!code" class="flex flex-col gap-5" novalidate @submit.prevent="generate">
      <UiField label="Nombre del dispositivo" hint="Por ejemplo, dónde está o quién lo usa." :error="nameError" required>
        <UiInput v-model="name" maxlength="60" placeholder="Ej.: Tablet de la barra" autocomplete="off" data-demo="nombre-dispositivo" />
      </UiField>
      <div class="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <UiButton variant="secondary" @click="open = false">Cancelar</UiButton>
        <UiButton type="submit" icon="qr-code" :loading="busy" loading-text="Generando…">Generar código</UiButton>
      </div>
    </form>

    <!-- Listo: el aparato canjeó el código -->
    <div v-else-if="status === 'used'" class="flex flex-col items-center gap-3 py-6 text-center" aria-live="polite">
      <span class="inline-flex size-16 items-center justify-center rounded-pill bg-success-bg text-success-fg">
        <Icon name="lucide:shield-check" class="size-8" aria-hidden="true" />
      </span>
      <p class="text-xl font-extrabold">{{ deviceName }} quedó autorizado</p>
      <p class="text-ink-muted">Ya puede mostrar el equipo y pedir el PIN.</p>
    </div>

    <!-- Paso 2: QR y código -->
    <div v-else class="flex flex-col gap-5">
      <div class="grid items-center gap-5 sm:grid-cols-[auto_minmax(0,1fr)]">
        <div :class="['mx-auto rounded-card border border-line bg-white p-3 transition-opacity duration-(--dur-fast)', expired && 'opacity-30']">
          <svg v-if="qr" :viewBox="`-2 -2 ${qr.size + 4} ${qr.size + 4}`" class="size-[240px]" role="img" :aria-label="`Código QR para autorizar ${name}`" shape-rendering="crispEdges">
            <rect :x="-2" :y="-2" :width="qr.size + 4" :height="qr.size + 4" fill="#fff" />
            <path :d="qr.path" fill="#000" />
          </svg>
        </div>
        <div class="flex flex-col gap-3 text-center sm:text-left">
          <p class="text-sm font-bold text-ink-muted">Código para «{{ name }}»</p>
          <p class="enroll-code tabular" :aria-label="`Código ${code.code.split('').join(' ')}`" data-demo="codigo-autorizacion">
            <span>{{ codeGroups[0] }}</span><span aria-hidden="true" class="w-3" /><span>{{ codeGroups[1] }}</span>
          </p>
          <p v-if="!expired" class="inline-flex items-center justify-center gap-2 font-bold sm:justify-start" aria-live="off">
            <Icon name="lucide:timer" class="size-5 text-ink-muted" aria-hidden="true" />
            Vence en <span class="tabular">{{ leftLabel }}</span>
          </p>
          <p v-else class="inline-flex items-center justify-center gap-2 font-bold text-danger-fg sm:justify-start" role="alert">
            <Icon name="lucide:circle-alert" class="size-5" aria-hidden="true" />
            El código venció
          </p>
          <p v-if="!expired" class="inline-flex items-center justify-center gap-2 text-sm text-ink-muted sm:justify-start" aria-live="polite">
            <UiSpinner /> Esperando al dispositivo…
          </p>
        </div>
      </div>

      <ol class="flex flex-col gap-2 rounded-control bg-surface-2 p-4 text-[15px]">
        <li class="flex gap-2"><span class="font-black text-ink-muted">1.</span><span>En el dispositivo nuevo, escanea el QR con la cámara.</span></li>
        <li class="flex gap-2"><span class="font-black text-ink-muted">2.</span><span>O abre <span class="break-all font-bold">{{ origin }}/login</span> y escribe el código.</span></li>
      </ol>

      <div class="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <UiButton variant="secondary" @click="open = false">{{ expired ? 'Cerrar' : 'Cancelar' }}</UiButton>
        <UiButton v-if="expired" icon="refresh-cw" :loading="busy" loading-text="Generando…" @click="generate">Generar otro</UiButton>
      </div>
    </div>
  </UiDialog>
</template>

<style scoped>
.enroll-code {
  display: inline-flex;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: clamp(40px, 11vw, 52px);
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.06em;
  color: var(--ink);
}
@media (min-width: 640px) {
  .enroll-code {
    justify-content: flex-start;
  }
}
</style>
