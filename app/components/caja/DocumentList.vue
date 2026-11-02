<script setup lang="ts">
/** Historial de documentos POS del turno. Tocar uno abre la vista imprimible (reimpresión) */
import { useCashierState } from '~/composables/caja/useCashier'

const emit = defineEmits<{ view: [id: string, number: string] }>()
const cashier = useCashierState()
const tz = computed(() => useSession().settings.value?.timezone ?? 'America/Bogota')
const total = computed(() => cashier.shiftDocuments.value.reduce((a, d) => a + (d.total ?? 0), 0))
</script>

<template>
  <UiCard padding="none" class="overflow-hidden" aria-label="Documentos del turno">
    <header class="flex items-baseline justify-between gap-3 border-b border-line px-4 py-3">
      <h2 class="text-lg font-extrabold">Documentos del turno</h2>
      <p class="text-sm text-ink-muted"><span data-money>{{ cashier.shiftDocuments.value.length }}</span> documentos · <UiMoney :value="total" /></p>
    </header>
    <div v-if="cashier.documentsStatus.value === 'loading'" class="space-y-2 p-3" aria-busy="true"><UiSkeleton v-for="n in 4" :key="n" class="h-14" /></div>
    <div v-else-if="cashier.documentsStatus.value === 'error'" class="p-4">
      <UiBanner tone="danger" icon="wifi-off" title="No pudimos cargar los documentos" description="Revisa la conexión e intenta de nuevo." />
      <UiButton class="mt-3" variant="secondary" icon="refresh-cw" @click="cashier.loadDocuments()">Reintentar</UiButton>
    </div>
    <UiEmptyState v-else-if="!cashier.shiftDocuments.value.length" icon="file-text" title="Sin documentos en este turno." description="Cada cuenta pagada genera su documento POS." />
    <ul v-else class="divide-y divide-line">
      <li v-for="d in cashier.shiftDocuments.value" :key="d.id">
        <button type="button" :data-demo="`document-${d.number}`" class="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left hover:bg-surface-2 focus-visible:outline-none focus-visible:shadow-[inset_var(--focus-ring)]" @click="emit('view', d.id, d.number)">
          <Icon name="lucide:file-text" class="size-5 shrink-0 text-ink-muted" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="block font-extrabold" data-money>{{ d.number }}</span>
            <span class="block text-sm text-ink-muted" data-money>{{ formatClock(d.issuedAt, tz) }}</span>
          </span>
          <UiStatusBadge status="neutral" icon="flask-conical" label="Simulado" size="sm" />
          <UiMoney :value="d.total" class="w-28 text-right text-[17px] font-bold" />
          <Icon name="lucide:printer" class="size-5 shrink-0 text-ink-muted" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </UiCard>
</template>
