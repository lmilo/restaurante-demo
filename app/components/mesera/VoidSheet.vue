<script setup lang="ts">
/**
 * Anular un plato con motivo (3–200 caracteres). Anula sin borrar: queda en el historial.
 * Lo ya servido necesita aprobación: si el servidor responde `void_requires_approval`, la misma
 * hoja pide quién aprueba (caja o admin) y su PIN, y reintenta con `approval` (docs/API.md §5).
 */
import type { OrderItemView, OrderView, StaffMember } from '~~/shared/types/api'
import { useMeseraContext } from '~/composables/mesera/useMesera'

const props = defineProps<{ item: OrderItemView | null; orderId: string }>()
const mesera = useMeseraContext()
const { toApiError } = useApi()
const emit = defineEmits<{ 'update:item': [i: OrderItemView | null]; voided: [o: OrderView] }>()

const REASONS = ['Cliente cambió de opinión', 'Error al tomar el pedido', 'Plato mal preparado', 'Se demoró demasiado']
const open = computed({ get: () => !!props.item, set: (v: boolean) => !v && emit('update:item', null) })
const reason = ref('')
const sending = ref(false)

// Aprobación (solo si el servidor la pide)
const needsApproval = ref(false)
const approvers = ref<StaffMember[]>([])
const approverId = ref<string | null>(null)
const pin = ref('')
const pinError = ref<string | null>(null)

watch(() => props.item, () => {
  reason.value = ''
  needsApproval.value = !!props.item && props.item.status === 'picked_up'
  approverId.value = null
  pin.value = ''
  pinError.value = null
})
watch(needsApproval, (v) => v && !approvers.value.length && void loadApprovers())

async function staffReq() {
  const r = await mesera.api('/api/auth/staff', { toast: false })
  return r
}
async function loadApprovers() {
  try {
    const r = await staffReq()
    approvers.value = r.users.filter((u) => u.role === 'admin' || u.role === 'cajero')
    if (approvers.value.length === 1) approverId.value = approvers.value[0]!.id
  } catch {
    pinError.value = 'No pudimos cargar quién aprueba. Revisa la conexión.'
  }
}

async function voidReq(itemId: string, body: { reason: string; approval?: { userId: string; pin: string } }) {
  const r = await mesera.api(`/api/orders/${props.orderId}/items/${itemId}/void`, { method: 'POST', body, toast: false })
  return r
}

const approvalReady = computed(() => !needsApproval.value || (!!approverId.value && /^\d{4}$/.test(pin.value)))
const blocker = computed(() => {
  if (reason.value.trim().length < 3) return 'Falta el motivo'
  if (needsApproval.value && !approverId.value) return 'Elige quién aprueba'
  if (needsApproval.value && !/^\d{4}$/.test(pin.value)) return 'Falta el PIN de 4 dígitos'
  return null
})

async function submit() {
  const item = props.item
  if (!item || blocker.value) return
  sending.value = true
  pinError.value = null
  try {
    const approval = needsApproval.value && approverId.value ? { userId: approverId.value, pin: pin.value } : undefined
    const order = await voidReq(item.id, { reason: reason.value.trim(), ...(approval ? { approval } : {}) })
    emit('voided', order)
    mesera.toast.show({ title: `Anulado: ${item.qty} ${item.name}` })
    emit('update:item', null)
  } catch (e) {
    const err = toApiError(e)
    if (err.code === 'void_requires_approval') {
      needsApproval.value = true
    } else if (err.code === 'approval_invalid') {
      pin.value = ''
      const left = Number(err.data.attemptsLeft)
      pinError.value = Number.isFinite(left) && left > 0 ? `PIN incorrecto. Quedan ${left} ${left === 1 ? 'intento' : 'intentos'}.` : 'PIN incorrecto.'
    } else if (err.code === 'too_many_attempts') {
      pin.value = ''
      const s = Number(err.data.retryAfterSeconds)
      pinError.value = `Demasiados intentos. Espera ${Number.isFinite(s) ? Math.ceil(s / 60) : 1} min y vuelve a intentar.`
    } else {
      mesera.toast.error(err.message)
    }
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <UiSheet
    v-model:open="open"
    :title="item ? `Anular ${item.qty} ${item.name}` : 'Anular'"
    :description="needsApproval ? 'Ya se sirvió: la anulación la aprueba caja o admin con su PIN.' : 'El plato sale de la pantalla de cocina. Queda registrado con tu nombre.'"
  >
    <div class="flex flex-col gap-4 pb-2">
      <div class="flex flex-wrap gap-2">
        <UiChip v-for="r in REASONS" :key="r" :pressed="reason === r" @update:pressed="reason = $event ? r : ''">{{ r }}</UiChip>
      </div>
      <UiField label="Motivo" hint="Al menos 3 letras.">
        <UiInput v-model="reason" maxlength="200" placeholder="¿Por qué se anula?" />
      </UiField>

      <section v-if="needsApproval" class="flex flex-col gap-3 rounded-card border-2 border-warning bg-warning-bg/40 p-3" aria-labelledby="approval-title">
        <h3 id="approval-title" class="flex items-center gap-2 text-[17px] font-extrabold">
          <Icon name="lucide:shield-check" class="size-5 shrink-0" aria-hidden="true" />Aprobación de caja o admin
        </h3>
        <div role="radiogroup" aria-label="Quién aprueba" class="flex flex-wrap gap-2">
          <UiChip v-for="a in approvers" :key="a.id" :pressed="approverId === a.id" @update:pressed="approverId = $event ? a.id : null">{{ a.name }}</UiChip>
          <p v-if="!approvers.length && !pinError" class="text-[15px] text-ink-muted">Cargando…</p>
        </div>
        <UiField label="PIN de quien aprueba" :error="pinError" hint="Que lo escriba esa persona.">
          <UiInput v-model="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="4" :invalid="!!pinError" @keyup.enter="submit" />
        </UiField>
      </section>
    </div>
    <template #footer>
      <UiButton block size="lg" variant="danger" icon="circle-x" :loading="sending" loading-text="Anulando…" :disabled="!!blocker || !approvalReady" @click="submit">
        {{ blocker ?? (needsApproval ? 'Aprobar y anular' : 'Anular plato') }}
      </UiButton>
    </template>
  </UiSheet>
</template>
