<script setup lang="ts">
import { useAdminList } from '~/composables/admin/useAdmin'
import { useAdminSettings } from '~/composables/admin/useSettings'

definePageMeta({ layout: false, roles: PAGE_ROLES.admin, title: 'Hoja de QR' })
useHead({ title: 'Hoja de QR' })

const tables = useAdminList((l) => l.tables)
const origin = ref('')
onMounted(() => { origin.value = window.location.origin })
// ?publica=1: una sola tarjeta con el QR de la carta pública (/m/<slug>), en vez de una por mesa
const publica = useRoute().query.publica === '1'
const settings = useAdminSettings()
const publicOn = computed(() => settings.data.value?.settings.modules.publicMenu === true)
const rows = computed(() =>
  tables.items.value
    .filter((t) => t.active)
    .sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label, 'es', { numeric: true }))
    .map((t) => ({ ...t, url: `${origin.value}/carta/${t.qrToken}` }))
)
function printSheet() {
  window.print()
}
const cards = computed(() => {
  if (!publica) return rows.value.map((t) => ({ id: t.id, label: t.label, url: t.url }))
  const slug = settings.data.value?.slug
  return origin.value && slug ? [{ id: 'publica', label: '', url: `${origin.value}/m/${slug}` }] : []
})
const codes = computed(() => (origin.value ? Object.fromEntries(cards.value.map((c) => [c.id, qrPath(c.url)])) : {}))
</script>

<template>
  <div class="min-h-dvh bg-bg text-ink">
    <header class="no-print sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-6 py-3">
      <div>
        <h1 class="text-lg font-extrabold">{{ publica ? 'QR de la carta pública' : 'Hoja de QR por mesa' }}</h1>
        <p class="text-sm text-ink-muted">{{ publica ? 'Una tarjeta A6 con el QR de la carta pública.' : `${rows.length} mesas activas. Cada tarjeta es tamaño A6: imprime en A4 y corta por la mitad dos veces.` }}</p>
      </div>
      <div class="flex gap-2">
        <UiButton variant="secondary" icon="arrow-left" to="/admin/mesas">Volver</UiButton>
        <UiButton icon="printer" :disabled="!cards.length" @click="printSheet">Imprimir</UiButton>
      </div>
    </header>
    <main class="mx-auto max-w-[900px] p-6">
      <UiBanner v-if="publica && settings.data.value && !publicOn" tone="warning" icon="triangle-alert" title="La carta pública está apagada." description="El QR no abrirá nada hasta que la enciendas en Ajustes › Módulos." class="mb-4" />
      <UiBanner v-if="tables.error.value" tone="danger" icon="circle-alert" title="No pudimos cargar las mesas." @click="tables.load" />
      <UiEmptyState v-else-if="!publica && !tables.loading.value && !rows.length" icon="qr-code" title="No hay mesas activas." description="Crea o activa una mesa para generar su QR." />
      <ul v-else class="sheet grid grid-cols-2 gap-4">
        <li v-for="t in cards" :key="t.id" class="qr-card flex aspect-[105/148] flex-col items-center justify-between rounded-card border border-line-strong bg-white p-6 text-center text-black">
          <UiBrandLogo class="h-9" />
          <div class="flex flex-col items-center gap-3">
            <template v-if="publica">
              <p class="text-sm font-bold uppercase tracking-widest">Nuestra carta</p>
              <p class="text-5xl font-extrabold leading-none">Escanea</p>
            </template>
            <template v-else>
              <p class="text-sm font-bold uppercase tracking-widest">Mesa</p>
              <p class="text-6xl font-extrabold leading-none">{{ t.label }}</p>
            </template>
            <svg v-if="codes[t.id]" :viewBox="`-2 -2 ${codes[t.id]!.size + 4} ${codes[t.id]!.size + 4}`" class="w-56" role="img" :aria-label="publica ? 'Código QR de la carta pública' : `Código QR de la mesa ${t.label}`" shape-rendering="crispEdges">
              <rect :x="-2" :y="-2" :width="codes[t.id]!.size + 4" :height="codes[t.id]!.size + 4" fill="#fff" />
              <path :d="codes[t.id]!.path" fill="#000" />
            </svg>
          </div>
          <p class="text-lg font-bold">Mira la carta aquí</p>
        </li>
      </ul>
    </main>
  </div>
</template>

<style>
@media print {
  @page { size: A4; margin: 8mm; }
  .no-print { display: none !important; }
  body { background: #fff !important; }
  .sheet { gap: 4mm; }
  .qr-card { break-inside: avoid; border-color: #999; border-radius: 0; }
}
</style>
