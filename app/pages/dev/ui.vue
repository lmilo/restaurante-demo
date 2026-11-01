<script setup lang="ts">
/**
 * Galería de componentes (solo en desarrollo). Copia de aquí los patrones: cada bloque usa los
 * componentes tal como deben usarse en las pantallas por rol. En producción responde 404.
 */
if (!import.meta.dev) throw createError({ statusCode: 404, statusMessage: 'not_found' })

definePageMeta({ layout: false })
useHead({ title: 'Galería de UI' })

const toast = useToast()
const thresholds = { warnMin: 8, lateMin: 15 }
// Fijos desde SSR para que el cronómetro no desajuste la hidratación
const starts = useState('gallery-starts', () => {
  const t = Date.now()
  return { ok: new Date(t - 2 * 60_000 - 14_000).toISOString(), warn: new Date(t - 9 * 60_000 - 40_000).toISOString(), late: new Date(t - 25 * 60_000 - 10_000).toISOString() }
})

const notes = reactive({ sinCebolla: true, salsaAparte: false, bienDorados: false, sinCilantro: true })
const allergies = reactive({ mani: true, mariscos: false, lacteos: false, gluten: false, otra: false })
const category = ref('tacos')
const segmented = ref('full')
const underline = ref('tickets')
const sheetOpen = ref(false)
const panelOpen = ref(false)
const dialogOpen = ref(false)
const loading = ref(false)
const text = ref('')
const note = ref('una con salsa verde')
const station = ref<string | number | null>('cocina')
const portions = ref<number | null>(3)
const float = ref<number | null>(200000)
const soldOut = ref(true)
const withError = ref('Ab')
const availabilityOpen = ref(false)
const { loggedIn } = useUserSession()

function fakeSend() {
  loading.value = true
  setTimeout(() => {
    loading.value = false
    toast.success('Enviado a cocina', { description: 'Mesa 7 · 5 platos' })
  }, 1400)
}

const categories = [
  { id: 'tacos', name: 'Tacos' },
  { id: 'antojitos', name: 'Antojitos' },
  { id: 'fuertes', name: 'Platos fuertes' },
  { id: 'bebidas', name: 'Bebidas' }
]
const sections = [
  { id: 'personal', label: 'Personal (claro)' },
  { id: 'carta', label: 'Carta (crema)' },
  { id: 'cocina', label: 'Cocina (oscuro)' }
]
</script>

<template>
  <div class="min-h-dvh bg-[#2A2622] pb-16">
    <header class="sticky top-0 z-30 border-b border-white/10 bg-[#2A2622]/95 text-[#F3EFE9] backdrop-blur">
      <div class="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 md:px-8">
        <p class="font-display text-xl">Galería de UI</p>
        <nav class="flex flex-wrap gap-1" aria-label="Superficies">
          <a v-for="s in sections" :key="s.id" :href="`#${s.id}`" class="rounded-control px-3 py-2 text-sm font-bold text-[#F3EFE9] hover:bg-white/10">{{ s.label }}</a>
        </nav>
        <p class="ml-auto text-sm text-[#B5ADA3]">Solo en desarrollo · contrato en <code class="font-mono">docs/UI.md</code></p>
      </div>
    </header>

    <div class="mx-auto flex max-w-[1440px] flex-col gap-10 px-4 pt-8 md:px-8">
      <!-- ═══════════════ PERSONAL ═══════════════ -->
      <UiSurface id="personal" surface="staff" as="section" class="scroll-mt-20 overflow-hidden rounded-xl">
        <div class="border-b border-line bg-surface px-5 py-4 md:px-8">
          <p class="caps text-xs text-ink-muted">Superficie · :root</p>
          <h2 class="text-2xl">Personal: mesera, caja, dashboard, admin</h2>
        </div>
        <div class="grid grid-cols-1 gap-6 p-5 md:p-8 lg:grid-cols-2 [&>*]:min-w-0">
          <UiCard title="Botones" subtitle="48 px; 56 px para la acción principal en la zona del pulgar">
            <div class="flex flex-col gap-4">
              <div class="flex flex-wrap gap-3">
                <UiButton icon="send">Enviar a cocina</UiButton>
                <UiButton variant="secondary">Revisar</UiButton>
                <UiButton variant="danger" icon="ban">Anular orden</UiButton>
                <UiButton variant="ghost" icon="undo-2">Deshacer</UiButton>
              </div>
              <div class="flex flex-wrap gap-3">
                <UiButton variant="success-outline" icon="check">Recogido</UiButton>
                <UiButton :loading="loading" loading-text="Enviando…" icon="send" @click="fakeSend">Probar carga</UiButton>
                <UiButton disabled>Falta el término</UiButton>
                <UiButton size="sm" variant="secondary" icon="download">Descargar QR (sm, escritorio)</UiButton>
              </div>
              <UiButton variant="success" size="lg" block icon="hand-platter">Recoger todo (5 platos)</UiButton>
              <UiButton size="lg" block>Cobrar $ 64.800</UiButton>
              <div class="flex items-center gap-2">
                <UiIconButton icon="log-out" label="Salir" />
                <UiIconButton icon="search" label="Buscar" variant="secondary" />
                <UiIconButton icon="plus" label="Agregar" variant="primary" size="lg" />
                <UiIconButton icon="trash-2" label="Quitar" variant="danger" />
                <UiIconButton icon="refresh-cw" label="Actualizando" loading />
              </div>
            </div>
          </UiCard>

          <UiCard title="Chips" subtitle="Notas rápidas (44 px), alergia y categorías">
            <div class="flex flex-col gap-5">
              <div>
                <p class="caps mb-2 text-xs text-ink-muted">Notas rápidas</p>
                <div class="flex flex-wrap gap-2">
                  <UiChip v-model:pressed="notes.sinCebolla" :count="2">Sin cebolla</UiChip>
                  <UiChip v-model:pressed="notes.salsaAparte">Salsa aparte</UiChip>
                  <UiChip v-model:pressed="notes.bienDorados">Bien dorados</UiChip>
                  <UiChip v-model:pressed="notes.sinCilantro">Sin cilantro</UiChip>
                </div>
              </div>
              <div class="rounded-card border-2 border-danger p-3">
                <p class="mb-2 flex items-center gap-2 text-[15px] font-black text-danger-fg">
                  <Icon name="lucide:shield-alert" class="size-5" aria-hidden="true" /> Alergia · va aparte, en rojo en la TV
                </p>
                <div class="flex flex-wrap gap-2">
                  <UiChip v-model:pressed="allergies.mani" tone="danger">Maní</UiChip>
                  <UiChip v-model:pressed="allergies.mariscos" tone="danger">Mariscos</UiChip>
                  <UiChip v-model:pressed="allergies.lacteos" tone="danger">Lácteos</UiChip>
                  <UiChip v-model:pressed="allergies.gluten" tone="danger">Gluten</UiChip>
                  <UiChip v-model:pressed="allergies.otra" tone="danger">Otra…</UiChip>
                </div>
              </div>
              <div>
                <p class="caps mb-2 text-xs text-ink-muted">Categorías</p>
                <div class="flex gap-2 overflow-x-auto pb-1">
                  <UiChip v-for="c in categories" :key="c.id" variant="category" :pressed="category === c.id" @click="category = c.id">{{ c.name }}</UiChip>
                </div>
              </div>
            </div>
          </UiCard>

          <UiCard title="Estados" subtitle="Palabra + icono, nunca solo color">
            <div class="flex flex-wrap gap-2">
              <UiStatusBadge status="soldout" />
              <UiStatusBadge status="portions" :count="3" />
              <UiStatusBadge status="portions" :count="12" />
              <UiStatusBadge status="allergy" label="Maní" />
              <UiStatusBadge status="held" />
              <UiStatusBadge status="ok" />
              <UiStatusBadge status="warn" />
              <UiStatusBadge status="late" label="25 min" />
              <UiStatusBadge status="success" label="Pagada" />
              <UiStatusBadge status="warning" label="Parcial" />
              <UiStatusBadge status="danger" label="Anulada" />
              <UiStatusBadge status="info" label="Para llevar" icon="shopping-bag" />
              <UiStatusBadge status="neutral" label="Borrador" />
              <UiStatusBadge status="success" label="sm" size="sm" />
            </div>
            <div class="mt-4 flex flex-col gap-2">
              <UiAllergyBlock note="Maní" :seat="2" />
              <UiAllergyBlock :note="null" item="Tacos de birria" />
            </div>
          </UiCard>

          <UiCard title="Campos" subtitle="Etiqueta siempre visible; error con icono debajo">
            <div class="grid gap-4 sm:grid-cols-2">
              <UiField label="Buscar plato" hint="Desde 2 letras, sin tildes">
                <UiInput v-model="text" icon="search" placeholder="birr, sua…" />
              </UiField>
              <UiField label="Referencia Nequi" :error="withError.length < 4 ? 'La referencia tiene al menos 4 caracteres.' : null" required>
                <UiInput v-model="withError" />
              </UiField>
              <UiField label="Nota para cocina" class="sm:col-span-2">
                <UiTextarea v-model="note" :maxlength="80" placeholder="Escribe algo para cocina…" />
              </UiField>
              <UiField label="Estación">
                <UiSelect v-model="station" :options="[{ value: 'cocina', label: 'Cocina' }, { value: 'barra', label: 'Barra' }]" />
              </UiField>
              <UiField label="Porciones">
                <UiNumberInput v-model="portions" :min="0" :max="99" />
              </UiField>
              <UiField label="Base del turno" hint="Pesos, sin decimales">
                <UiNumberInput v-model="float" money :step="10000" />
              </UiField>
              <UiField label="Deshabilitado"><UiInput model-value="Solo lectura" disabled /></UiField>
              <UiSwitch v-model="soldOut" tone="danger" label="Agotado" />
            </div>
          </UiCard>

          <UiCard title="Dinero y cronómetros" subtitle="Cifras tabulares: no se mueven al cambiar">
            <dl class="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-[17px]">
              <dt class="text-ink-muted">Subtotal</dt><dd class="text-right"><UiMoney :value="60000" /></dd>
              <dt class="text-ink-muted">INC 8 %</dt><dd class="text-right"><UiMoney :value="4800" /></dd>
              <dt class="text-lg font-extrabold">Total</dt><dd class="text-right text-3xl font-black"><UiMoney :value="64800" /></dd>
              <dt class="text-ink-muted">Diferencia de arqueo</dt><dd class="text-right font-bold text-danger-fg"><UiMoney :value="-12000" /></dd>
              <dt class="text-ink-muted">KPI compacto</dt><dd class="text-right font-bold"><UiMoney :value="2400000" compact /></dd>
            </dl>
            <div class="mt-5 flex flex-wrap items-center gap-5 text-lg">
              <UiElapsed :start="starts.ok" :thresholds="thresholds" />
              <UiElapsed :start="starts.warn" :thresholds="thresholds" />
              <UiElapsed :start="starts.late" :thresholds="thresholds" />
              <UiElapsed :start="starts.ok" />
            </div>
          </UiCard>

          <UiCard title="Avisos" subtitle="Banner persistente, toast efímero, conexión">
            <div class="flex flex-col gap-3">
              <UiBanner icon="timer" title="Mesa 2 lleva 25 min sin recoger" description="5 platos siguen en cocina." @click="toast.info('Ir a la mesa 2')" />
              <UiBanner compact title="+2 mesas sin recoger" />
              <UiBanner tone="info" title="Turno abierto desde las 11:02" />
              <UiBanner tone="danger" title="No pudimos registrar el pago" description="Revisa la conexión e inténtalo otra vez; la cuenta sigue abierta." />
              <div class="flex flex-wrap gap-2 pt-1">
                <UiButton size="sm" variant="secondary" @click="toast.show({ title: 'Recogido: 2 Birria', action: { label: 'Deshacer', onClick: () => { toast.info('Deshecho: vuelve a la TV') } } })">Toast con Deshacer</UiButton>
                <UiButton size="sm" variant="secondary" @click="toast.success('Enviado a cocina')">Éxito</UiButton>
                <UiButton size="sm" variant="secondary" @click="toast.warning('Guardado. Se envía solo al volver la conexión', { icon: 'wifi-off' })">Offline</UiButton>
                <UiButton size="sm" variant="secondary" @click="toast.error('La gringa se agotó mientras enviabas', { description: 'Quítala o cámbiala por otro plato.' })">Error</UiButton>
              </div>
              <div class="flex flex-wrap items-center gap-4 pt-2">
                <UiOnlineIndicator status="online" />
                <UiOnlineIndicator status="reconnecting" />
                <UiOnlineIndicator status="offline" />
              </div>
              <UiOnlineIndicator status="offline" variant="banner" :queued="2" :offline-since="Date.parse(starts.warn)" class="rounded-control" />
            </div>
          </UiCard>

          <UiCard title="Capas y pestañas" subtitle="Hoja inferior, panel lateral, diálogo, segmentado">
            <div class="flex flex-col gap-5">
              <div class="flex flex-wrap gap-3">
                <UiButton variant="secondary" icon="panel-bottom" @click="sheetOpen = true">Abrir hoja</UiButton>
                <UiButton variant="secondary" icon="panel-right" @click="panelOpen = true">Abrir panel</UiButton>
                <UiButton variant="danger" @click="dialogOpen = true">Reiniciar demo</UiButton>
                <UiButton v-if="loggedIn" variant="secondary" icon="ban" @click="availabilityOpen = true">Agotados (compartido)</UiButton>
              </div>
              <UiTabs
                v-model="segmented"
                variant="segmented"
                label="Forma de cobro"
                :items="[{ value: 'full', label: 'Por orden' }, { value: 'seat', label: 'Por puesto' }, { value: 'items', label: 'Por ítem' }, { value: 'equal', label: 'Iguales' }]"
              />
              <UiTabs
                v-model="underline"
                label="Vista"
                :items="[{ value: 'tickets', label: 'En cocina', count: 5 }, { value: 'done', label: 'Ya recogidos', count: 2 }]"
              >
                <template #tickets><p class="text-ink-muted">Contenido de la pestaña «En cocina».</p></template>
                <template #done><p class="text-ink-muted">Contenido de la pestaña «Ya recogidos».</p></template>
              </UiTabs>
            </div>
          </UiCard>

          <UiCard title="Vacíos, carga y marca">
            <div class="grid gap-4 sm:grid-cols-2">
              <UiEmptyState icon="armchair" title="Todo tranquilo por ahora." description="Toca una mesa para abrir un pedido." class="rounded-card bg-surface-2" />
              <div class="flex flex-col gap-3">
                <UiSkeleton class="h-9 w-40" />
                <UiSkeleton :lines="3" />
                <UiSkeleton class="h-24" rounded="card" />
              </div>
            </div>
            <div class="mt-4 flex flex-wrap items-center gap-6 border-t border-line pt-4">
              <UiBrandLogo class="h-10" />
              <UiBrandLogo variant="name" />
            </div>
          </UiCard>
        </div>
      </UiSurface>

      <!-- ═══════════════ CARTA ═══════════════ -->
      <UiSurface id="carta" surface="carta" as="section" class="scroll-mt-20 overflow-hidden rounded-xl">
        <div class="border-b border-line bg-surface px-5 py-4 md:px-8">
          <p class="caps text-xs text-ink-muted">Superficie · data-surface="carta"</p>
          <h2 class="text-2xl">Carta del cliente (QR)</h2>
        </div>
        <div class="grid grid-cols-1 gap-8 p-5 md:p-8 lg:grid-cols-[400px_1fr] [&>*]:min-w-0">
          <div class="mx-auto w-full max-w-[400px] overflow-hidden rounded-card border border-line bg-bg shadow-md">
            <div class="flex items-center justify-between px-4 py-3">
              <UiBrandLogo class="h-9" />
              <span class="text-sm font-bold text-ink-muted">Mesa 4</span>
            </div>
            <div class="flex gap-2 overflow-x-auto px-4 pb-3">
              <UiChip v-for="c in categories" :key="c.id" variant="category" :pressed="category === c.id" @click="category = c.id">{{ c.name }}</UiChip>
            </div>
            <div class="px-4 pb-4">
              <h3 class="mb-2 font-display text-2xl font-normal">Tacos</h3>
              <article class="flex gap-3 border-b border-line py-3">
                <div class="min-w-0 flex-1">
                  <p class="font-display text-lg leading-tight">Tacos de birria</p>
                  <p class="mt-1 line-clamp-2 text-sm text-ink-muted">Orden de 3. Res en adobo de chiles secos, queso fundido y consomé.</p>
                  <div class="mt-2 flex flex-wrap items-center gap-2">
                    <UiMoney :value="24000" display class="text-lg text-brand" />
                    <UiStatusBadge status="portions" :count="3" size="sm" />
                  </div>
                  <div class="mt-2 flex gap-1.5"><UiStatusBadge status="allergen" label="Lácteos" icon="milk-off" size="sm" /></div>
                </div>
                <img src="/menu/tacos-de-birria.jpg" alt="" class="size-[104px] shrink-0 rounded-control object-cover" />
              </article>
              <article class="flex gap-3 border-b border-line py-3" aria-label="Gringa al pastor, agotado por hoy">
                <div class="min-w-0 flex-1">
                  <p class="font-display text-lg leading-tight text-ink-muted">Gringa al pastor</p>
                  <p class="mt-1 line-clamp-2 text-sm text-ink-muted">Tortilla de harina, pastor, queso fundido y piña.</p>
                  <div class="mt-2 flex flex-wrap items-center gap-2">
                    <UiMoney :value="19000" display strike class="text-lg text-ink-muted" />
                    <UiStatusBadge status="soldout" size="sm" />
                  </div>
                </div>
                <div class="relative size-[104px] shrink-0 overflow-hidden rounded-control">
                  <img src="/menu/gringa.jpg" alt="" class="size-full object-cover grayscale-[.55] opacity-80" />
                  <span class="stripe absolute inset-0" aria-hidden="true" />
                </div>
              </article>
              <article class="flex gap-3 py-3">
                <div class="min-w-0 flex-1">
                  <p class="font-display text-lg leading-tight">Quesadilla de tinga</p>
                  <p class="mt-1 text-sm text-ink-muted">Pollo deshebrado en chipotle con queso.</p>
                  <UiMoney :value="18000" display class="mt-2 inline-block text-lg text-brand" />
                </div>
                <div class="flex size-[104px] shrink-0 items-center justify-center rounded-control bg-surface-2">
                  <img src="/brand/isotipo.svg" alt="" class="size-10 opacity-20" />
                </div>
              </article>
              <p class="mt-3 text-xs text-ink-muted">Precios con INC incluido. Si tienes alguna alergia, cuéntale a tu mesera antes de pedir.</p>
            </div>
          </div>
          <div class="flex flex-col gap-6">
            <UiCard title="Acción y estados en la carta" subtitle="La acción es la marca (terracota). Sin botón de pedir">
              <div class="flex flex-wrap gap-3">
                <UiButton>Ver plato</UiButton>
                <UiButton variant="secondary">Cerrar</UiButton>
                <UiStatusBadge status="soldout" />
                <UiStatusBadge status="portions" :count="3" />
                <UiStatusBadge status="allergen" label="Gluten" icon="wheat-off" />
                <UiStatusBadge status="allergen" label="Vegetariano" icon="leaf" />
              </div>
            </UiCard>
            <UiCard title="Vacío y carga">
              <UiEmptyState icon="utensils-crossed" title="Esta sección vuelve pronto." />
              <div class="flex gap-3"><UiSkeleton class="h-[104px] flex-1" /><UiSkeleton class="size-[104px]" /></div>
            </UiCard>
          </div>
        </div>
      </UiSurface>

      <!-- ═══════════════ COCINA ═══════════════ -->
      <UiSurface id="cocina" surface="cocina" as="section" class="scroll-mt-20 overflow-hidden rounded-xl">
        <div class="border-b border-line px-6 py-4">
          <p class="text-kds-meta font-semibold text-ink-muted">Superficie · data-surface="cocina" · solo lectura, sin foco ni hover</p>
          <h2 class="text-[32px]">Cocina (TV 1920×1080, lectura a 2–3 m)</h2>
        </div>
        <div class="grid grid-cols-1 gap-6 p-6 xl:grid-cols-2 [&>*]:min-w-0">
          <div class="flex flex-col gap-5 rounded-card bg-surface p-5">
            <p class="text-kds-meta font-bold text-ink-muted">Escala de cocina (no se reduce al compactar)</p>
            <p class="text-kds-head font-black">M2 <span class="font-mono" data-timer>25:10</span></p>
            <p class="text-kds-item font-semibold text-kds-item-ink"><span class="font-mono">2</span> Tacos de birria</p>
            <p class="text-kds-mod font-black uppercase text-kds-mod-ink">1 sin queso</p>
            <p class="text-kds-mod font-bold text-kds-note">"la salsa aparte"</p>
            <p class="flex items-center gap-3 bg-kds-order-note-bg px-3 py-2 text-kds-order-note font-black text-[var(--kds-order-note-on)]">
              <Icon name="lucide:message-square-text" class="size-7" aria-hidden="true" /> Cliente con afán
            </p>
            <UiAllergyBlock variant="kds" note="Maní" :seat="2" />
          </div>
          <div class="flex flex-col gap-5 rounded-card bg-surface p-5">
            <p class="text-kds-meta font-bold text-ink-muted">Estados y disponibilidad</p>
            <div class="flex flex-wrap gap-3">
              <UiStatusBadge status="ok" />
              <UiStatusBadge status="warn" />
              <UiStatusBadge status="late" />
              <UiStatusBadge status="held" />
              <UiStatusBadge status="soldout" />
              <UiStatusBadge status="portions" :count="3" />
            </div>
            <div class="flex flex-wrap items-center gap-6 text-kds-head">
              <UiElapsed :start="starts.ok" :thresholds="thresholds" />
              <UiElapsed :start="starts.late" :thresholds="thresholds" v-slot="{ label, urgency }">
                <span class="font-mono font-black" data-timer>{{ label }} <span class="text-kds-meta text-ink-muted">urgency = {{ urgency }}</span></span>
              </UiElapsed>
            </div>
            <UiEmptyState size="kds" title="Sin pedidos pendientes." class="rounded-card bg-surface-2 !py-12" />
            <div class="flex flex-col gap-3 border-t border-line pt-4">
              <UiOnlineIndicator status="online" variant="bar" :last-event-at="Date.parse(starts.ok)" />
              <UiOnlineIndicator status="reconnecting" variant="bar" />
              <UiOnlineIndicator status="offline" variant="bar" :offline-since="Date.parse(starts.warn)" />
            </div>
          </div>
        </div>
      </UiSurface>
    </div>

    <UiSheet v-model:open="sheetOpen" title="Tacos al pastor ×2" description="Puesto 2 · $ 42.000">
      <div class="flex flex-col gap-5">
        <div>
          <p class="mb-2 flex items-center justify-between font-bold">Tortilla <UiStatusBadge status="warning" label="Obligatorio · elige 1" size="sm" icon="list-checks" /></p>
          <div class="grid grid-cols-2 gap-2"><UiButton variant="secondary">Maíz</UiButton><UiButton variant="secondary">Harina</UiButton></div>
        </div>
        <div class="flex flex-wrap gap-2">
          <UiChip v-model:pressed="notes.sinCebolla">Sin cebolla</UiChip>
          <UiChip v-model:pressed="notes.salsaAparte">Salsa aparte</UiChip>
        </div>
        <UiField label="Nota para cocina"><UiTextarea v-model="note" :maxlength="80" /></UiField>
      </div>
      <template #footer><UiButton block size="lg" disabled>Falta la tortilla</UiButton></template>
    </UiSheet>

    <UiSheet v-model:open="panelOpen" side="right" title="Editar plato" description="Tacos al pastor">
      <div class="flex flex-col gap-4">
        <UiField label="Nombre"><UiInput model-value="Tacos al pastor" /></UiField>
        <UiField label="Precio (con INC)"><UiNumberInput :model-value="21000" money :step="500" /></UiField>
      </div>
      <template #footer><UiButton block>Guardar cambios</UiButton></template>
    </UiSheet>

    <UiSheet v-if="loggedIn" v-model:open="availabilityOpen" title="Agotados" description="Mesera y caja usan esta misma lista">
      <SharedAvailabilityList />
    </UiSheet>

    <UiDialog v-model:open="dialogOpen" title="¿Reiniciar la demo?" description="Se borran los pedidos de la demo y vuelven los datos de ejemplo.">
      <template #footer="{ close }">
        <UiButton variant="secondary" @click="close">Cancelar</UiButton>
        <UiButton variant="danger" @click="close(); toast.success('Demo reiniciada')">Reiniciar demo</UiButton>
      </template>
    </UiDialog>
  </div>
</template>
