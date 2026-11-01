<script setup lang="ts">
/**
 * Estado de la conexión en vivo (SSE). Se alimenta de useStream:
 *
 *   <UiOnlineIndicator :status="stream.status.value" :last-event-at="stream.lastEventAt.value"
 *                      :offline-since="stream.offlineSince.value" variant="bar" />
 *
 * - `badge` (barra del personal): punto + palabra.
 * - `bar` (pie de la TV de cocina): "En línea · actualizado hace 2 s" / "Reconectando…" / "Sin conexión desde 12:40".
 * - `banner` (mesera): no se ve en línea; ámbar al reconectar o sin conexión, con pedidos en cola.
 */
import type { StreamStatus } from '~/composables/useStream'

const props = withDefaults(
  defineProps<{
    status: StreamStatus
    lastEventAt?: number | null
    offlineSince?: number | null
    queued?: number
    variant?: 'badge' | 'bar' | 'banner'
  }>(),
  { variant: 'badge', queued: 0 }
)

const now = useNow()
const ago = computed(() => {
  if (!props.lastEventAt) return null
  const s = Math.max(0, Math.round((now.value - props.lastEventAt) / 1000))
  return s < 60 ? `hace ${s} s` : `hace ${Math.floor(s / 60)} min`
})
const since = computed(() => (props.offlineSince ? formatClock(new Date(props.offlineSince)) : null))

const word = computed(() => {
  switch (props.status) {
    case 'online':
      return 'En línea'
    case 'connecting':
      return 'Conectando…'
    case 'reconnecting':
      return 'Reconectando…'
    default:
      return since.value ? `Sin conexión desde ${since.value}` : 'Sin conexión'
  }
})

const dot = computed(() =>
  props.status === 'online' ? 'bg-success cocina:bg-[var(--kds-online)]' : props.status === 'offline' ? 'bg-danger' : 'bg-warning'
)
const text = computed(() =>
  props.status === 'online'
    ? 'text-success-fg cocina:text-[var(--kds-online)]'
    : props.status === 'offline'
      ? 'text-danger-fg'
      : 'text-warning-fg'
)
</script>

<template>
  <div v-if="variant === 'badge'" role="status" :class="['inline-flex items-center gap-2 text-sm font-bold', text]">
    <span :class="['size-2.5 rounded-pill', dot, status === 'online' && 'animate-[live-dot_2.4s_ease-in-out_infinite]']" aria-hidden="true" />
    <Icon v-if="status === 'offline'" name="lucide:wifi-off" class="size-4" aria-hidden="true" />
    <span>{{ status === 'offline' ? 'Sin conexión' : word }}</span>
  </div>

  <div v-else-if="variant === 'bar'" role="status" class="flex items-center gap-3 text-kds-meta font-bold">
    <span :class="['size-3 rounded-pill', dot]" aria-hidden="true" />
    <Icon v-if="status === 'offline'" name="lucide:wifi-off" class="size-6 text-danger-fg" aria-hidden="true" />
    <span :class="text">{{ word }}</span>
    <span v-if="status === 'online' && ago" class="font-semibold text-ink-muted">actualizado {{ ago }}</span>
  </div>

  <div
    v-else-if="status !== 'online'"
    role="status"
    :class="[
      'flex items-start gap-3 border-l-[6px] px-4 py-3',
      status === 'offline' ? 'border-warning bg-warning-bg text-warning-fg' : 'border-warning bg-warning-bg/70 text-warning-fg'
    ]"
  >
    <Icon :name="status === 'offline' ? 'lucide:wifi-off' : 'lucide:refresh-cw'" class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
    <div class="text-[15px] leading-snug">
      <p class="font-extrabold">{{ word }}</p>
      <p v-if="status === 'offline'">
        {{ queued > 0 ? `${queued} ${queued === 1 ? 'pedido guardado' : 'pedidos guardados'}: se envían solos cuando vuelva el internet. No los repitas.` : 'Lo que hagas queda guardado y se envía solo cuando vuelva el internet.' }}
      </p>
    </div>
  </div>
</template>
