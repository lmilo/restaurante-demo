<script setup lang="ts">
/**
 * Pedido del cliente: revisar, ajustar cantidades, enviar y, al final, ver qué salió y qué no.
 * Lo agotado no se oculta ni se envía a escondidas: la persona decide quitarlo.
 */
import type { QrCartLine } from '~/composables/carta/useQrCart'
import type { ApiError } from '~/composables/useApi'
import type { QrOrderResponse } from '~~/shared/types/api'

const props = defineProps<{
  lines: QrCartLine[]
  units: number
  total: number
  sending: boolean
  error: ApiError | null
  result: QrOrderResponse | null
  tableLabel: string
  /** Ids de producto que ya no se pueden pedir (agotados o retirados) */
  unavailable: Set<string>
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ qty: [key: string, qty: number]; remove: [key: string]; send: []; done: [] }>()

const REASON: Record<string, string> = {
  sold_out: 'Agotado hoy',
  portions_exhausted: 'Se agotó',
  portions_insufficient: 'No alcanzan las porciones',
  retired: 'Ya no está en la carta'
}
const blocked = computed(() => props.lines.some((l) => props.unavailable.has(l.productId)))
const errorText = computed(() => {
  const e = props.error
  if (!e) return ''
  if (e.code === 'module_disabled') return 'El pedido desde el QR no está disponible ahora. Pídeselo a tu mesera.'
  return e.message
})
// Al cerrar la confirmación se descarta el resultado: la próxima vez la hoja vuelve a mostrar el pedido
watch(open, (o) => { if (!o && props.result) emit('done') })
</script>

<template>
  <UiSheet v-model:open="open" :title="result ? 'Pedido enviado' : 'Tu pedido'" :description="`Mesa ${tableLabel}`">
    <div v-if="result" class="flex flex-col gap-4" data-demo="carta-result">
      <div v-if="result.sent.length" class="flex items-start gap-3 rounded-card bg-success-bg p-3 text-success-fg">
        <Icon name="lucide:circle-check" class="mt-0.5 size-6 shrink-0" aria-hidden="true" />
        <p class="text-[16px] font-bold">Ya está en preparación. Total de lo enviado: <UiMoney :value="result.total" /></p>
      </div>
      <div v-else class="flex items-start gap-3 rounded-card bg-warning-bg p-3 text-warning-fg">
        <Icon name="lucide:circle-alert" class="mt-0.5 size-6 shrink-0" aria-hidden="true" />
        <p class="text-[16px] font-bold">No salió nada: todo lo que pediste se agotó.</p>
      </div>
      <section v-if="result.sent.length" aria-label="Lo que salió">
        <h3 class="caps mb-1 text-xs text-ink-muted">Salió</h3>
        <ul class="divide-y divide-line">
          <li v-for="(s, i) in result.sent" :key="`s${i}`" class="flex items-center gap-3 py-2 text-[16px] font-bold">
            <span class="tabular w-8 shrink-0 text-ink-muted">{{ s.qty }}×</span>{{ s.name }}
          </li>
        </ul>
      </section>
      <section v-if="result.rejected.length" aria-label="Lo que no salió">
        <h3 class="caps mb-1 text-xs text-danger-fg">No salió</h3>
        <ul class="divide-y divide-line">
          <li v-for="(r, i) in result.rejected" :key="`r${i}`" class="flex items-center justify-between gap-3 py-2 text-[16px]">
            <span class="font-bold"><span class="tabular mr-2 text-ink-muted">{{ r.qty }}×</span>{{ r.name }}</span>
            <UiStatusBadge status="soldout" :label="REASON[r.reason] ?? 'No disponible'" size="sm" />
          </li>
        </ul>
      </section>
      <p class="text-sm text-ink-muted">Si necesitas algo más, avísale a tu mesera.</p>
    </div>

    <div v-else class="flex flex-col gap-3">
      <UiBanner v-if="errorText" tone="danger" icon="circle-alert" :title="errorText" />
      <ul class="divide-y divide-line" role="list">
        <li v-for="l in lines" :key="l.key" class="flex flex-col gap-2 py-3">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p :class="['text-[17px] font-extrabold leading-tight', unavailable.has(l.productId) && 'text-ink-muted']">{{ l.name }}</p>
              <p v-if="l.modifierNames.length" class="text-sm text-ink-muted">{{ l.modifierNames.join(' · ') }}</p>
              <p v-if="l.note" class="text-sm text-ink-muted [overflow-wrap:anywhere]">Nota: {{ l.note }}</p>
              <UiStatusBadge v-if="unavailable.has(l.productId)" status="soldout" label="Agotado: quítalo para enviar" size="sm" class="mt-1" />
            </div>
            <UiMoney :value="l.unitPrice * l.qty" :strike="unavailable.has(l.productId)" class="tabular shrink-0 text-[17px] font-extrabold" />
          </div>
          <div class="flex items-center justify-between gap-3">
            <div class="w-40">
              <UiNumberInput :model-value="l.qty" :min="1" :max="20" :aria-label="`Cantidad de ${l.name}`" @update:model-value="(v: number | null) => emit('qty', l.key, v ?? 1)" />
            </div>
            <UiIconButton icon="trash-2" :label="`Quitar ${l.name}`" variant="ghost" @click="emit('remove', l.key)" />
          </div>
        </li>
      </ul>
      <p class="flex items-center justify-between rounded-card bg-surface-2 px-4 py-3 text-[17px] font-bold">
        Total <UiMoney :value="total" class="text-xl font-black" />
      </p>
      <p class="text-sm text-ink-muted">Se envía directo a la barra o la cocina. Si algo se agotó, te lo decimos al enviar.</p>
    </div>

    <template #footer>
      <UiButton v-if="result" block size="lg" icon="arrow-left" @click="open = false">Volver a la carta</UiButton>
      <UiButton
        v-else
        block
        size="lg"
        :icon="blocked || !lines.length ? undefined : 'send'"
        :loading="sending"
        loading-text="Enviando…"
        :disabled="blocked || !lines.length"
        data-demo="carta-send"
        @click="emit('send')"
      >{{ !lines.length ? 'Tu pedido está vacío' : blocked ? 'Quita lo agotado para enviar' : `Enviar pedido · ${units} ${units === 1 ? 'producto' : 'productos'}` }}</UiButton>
    </template>
  </UiSheet>
</template>
