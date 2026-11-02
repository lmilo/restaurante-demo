<script setup lang="ts">
/**
 * Vista del documento POS: vista previa a 80 mm y botón Imprimir (impresora térmica).
 * Al imprimir se oculta toda la app y solo sale una copia del recibo colgada de <body>
 * (el diálogo está en un portal con transform, que rompería el posicionamiento de impresión).
 */
import type { FiscalDocument as PosDocumentView } from '~~/shared/types/api'
import { useCashierState } from '~/composables/caja/useCashier'

const props = defineProps<{ documentId: string | null; change?: number; heading?: string }>()
const open = defineModel<boolean>('open', { default: false })
const cashier = useCashierState()

const doc = ref<PosDocumentView | null>(null)
const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')

async function load() {
  if (!props.documentId) return
  status.value = 'loading'
  doc.value = null
  try {
    doc.value = await cashier.fetchDocument(props.documentId)
    status.value = 'ready'
  } catch {
    status.value = 'error'
  }
}
watch(() => [open.value, props.documentId] as const, ([o]) => { if (o) load() }, { immediate: true })

function print() {
  window.print()
}
</script>

<template>
  <UiSheet v-model:open="open" side="right" :title="heading ?? 'Documento POS'" description="Documento equivalente electrónico simulado.">
    <div class="flex flex-col items-center gap-4 pb-2">
      <UiBanner v-if="change && change > 0" tone="success" icon="hand-coins" class="w-full" :title="`Cambio: ${formatMoney(change)}`" description="Devuélvelo al cliente antes de imprimir." />
      <div v-if="status === 'loading'" class="w-[80mm] max-w-full" aria-busy="true"><UiSkeleton :lines="12" /></div>
      <div v-else-if="status === 'error'" class="w-full">
        <UiBanner tone="danger" icon="wifi-off" title="No pudimos cargar el documento" description="El cobro ya quedó registrado. Intenta de nuevo." />
        <UiButton class="mt-3" variant="secondary" icon="refresh-cw" @click="load">Reintentar</UiButton>
      </div>
      <div v-else-if="doc" class="overflow-hidden rounded-control border border-line bg-white shadow-md" data-testid="pos-preview"><CajaPosReceipt :doc="doc" /></div>
    </div>
    <template #footer>
      <div class="flex items-center gap-2">
        <UiButton variant="secondary" @click="open = false">Cerrar</UiButton>
        <UiButton icon="printer" class="flex-1" :disabled="!doc" @click="print">{{ doc ? 'Imprimir' : 'Cargando documento' }}</UiButton>
      </div>
    </template>
  </UiSheet>
  <Teleport v-if="open && doc" to="body"><div class="pos-print-root"><CajaPosReceipt :doc="doc" /></div></Teleport>
</template>

<style>
.pos-print-root { display: none; }
@page { size: 80mm auto; margin: 0; }
@media print {
  body > *:not(.pos-print-root) { display: none !important; }
  html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }
  .pos-print-root { display: block !important; }
}
</style>
