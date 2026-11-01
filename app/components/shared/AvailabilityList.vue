<script setup lang="ts">
/**
 * Disponibilidad (agotados y porciones), compartida por mesera y caja (LAYOUT.md §Disponibilidad).
 * Solo la lista: la página decide dónde va (hoja "Agotados", panel, pantalla propia).
 *
 *   const stream = useStream(['waiter', 'menu'], { … })
 *   <UiSheet v-model:open="showAvailability" title="Agotados">
 *     <SharedAvailabilityList :stream="stream" />
 *   </UiSheet>
 *
 * - Platos sin conteo: switch "Agotado" (rojo). Se reinicia solo a medianoche.
 * - Platos del día con porciones: stepper "− N +"; en 0 queda agotado.
 * - Cada cambio muestra toast con "Deshacer" y llega en vivo a la carta QR, la cocina y las demás
 *   pantallas (product.availability_changed). Con `stream`, la lista también se actualiza sola.
 */
import type { AvailabilityResult, MenuProduct } from '~~/shared/types/api'

const props = defineProps<{ stream?: { on: (type: string, handler: (e: { payload: Record<string, unknown> }) => void) => () => void } }>()

const { api } = useApi()
const toast = useToast()

async function loadMenu() {
  const r = await api('/api/menu')
  return r
}
// Sin await: el componente suele montarse dentro de una hoja (portal) donde no hay Suspense
const { data: menu, status, refresh } = useAsyncData('availability-menu', loadMenu, { server: false })

type Row = MenuProduct & { categoryName: string }
const overrides = ref<Record<string, AvailabilityResult>>({})
const busy = ref<Record<string, boolean>>({})
const query = ref('')
const filter = ref<'all' | 'off'>('all')

const rows = computed<Row[]>(() =>
  (menu.value?.categories ?? []).flatMap((c) =>
    c.products.map((p) => ({ ...p, ...(overrides.value[p.id] ?? {}), categoryName: c.name }) as Row)
  )
)

function fold(text: string) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

const visible = computed(() => {
  const q = fold(query.value.trim())
  return rows.value.filter((r) => {
    if (filter.value === 'off' && r.available) return false
    return q.length < 2 || fold(r.name).includes(q) || fold(r.categoryName).includes(q)
  })
})
const offCount = computed(() => rows.value.filter((r) => !r.available).length)

function apply(result: AvailabilityResult) {
  overrides.value = { ...overrides.value, [result.id]: result }
}

let off: (() => void) | undefined
onMounted(() => {
  off = props.stream?.on('product.availability_changed', (e) => {
    for (const p of (e.payload.products as AvailabilityResult[] | undefined) ?? []) apply(p)
  })
})
onBeforeUnmount(() => off?.())

async function run(row: Row, action: () => Promise<AvailabilityResult>) {
  busy.value = { ...busy.value, [row.id]: true }
  try {
    apply(await action())
  } finally {
    busy.value = { ...busy.value, [row.id]: false }
  }
}

// Llamadas en funciones propias con resultado en const: si el tipo de destino guía la inferencia
// de api(), TypeScript recorre todas las rutas al revés y se ahoga (ver docs/UI.md §useApi)
async function requestSoldOut(id: string, soldOut: boolean) {
  if (soldOut) {
    const r = await api(`/api/products/${id}/sold-out`, { method: 'POST' })
    return r
  }
  const r = await api(`/api/products/${id}/restock`, { method: 'POST', body: {} })
  return r
}
async function requestPortions(id: string, portions: number) {
  const r = await api(`/api/products/${id}/portions`, { method: 'PUT', body: { portions } })
  return r
}

async function setSoldOut(row: Row, soldOut: boolean) {
  const before = row.available
  await run(row, () => requestSoldOut(row.id, soldOut))
  toast.show({
    title: soldOut ? `${row.name}: agotado hasta mañana` : `${row.name}: disponible otra vez`,
    variant: 'neutral',
    action: { label: 'Deshacer', onClick: () => setSoldOut(row, !before) }
  })
}

// El stepper dispara muchos cambios seguidos: se manda el último después de una pausa corta
const pending = new Map<string, ReturnType<typeof setTimeout>>()
function setPortions(row: Row, portions: number | null) {
  if (portions === null || portions === row.portionsLeft) return
  apply({ id: row.id, available: portions > 0, unavailableReason: portions > 0 ? null : 'portions_exhausted', soldOutUntil: null, portionsLeft: portions } as AvailabilityResult)
  clearTimeout(pending.get(row.id))
  pending.set(
    row.id,
    setTimeout(() => {
      void run(row, () => requestPortions(row.id, portions)).catch(() => refresh())
    }, 500)
  )
}

function statusText(r: Row) {
  if (r.portionsLeft !== null) return r.portionsLeft > 0 ? `Quedan ${r.portionsLeft}` : 'Se acabaron las porciones'
  if (!r.available) return 'Agotado hoy · vuelve solo mañana'
  return 'Disponible'
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="sticky top-0 z-10 -mx-1 flex flex-col gap-3 bg-surface px-1 pb-1">
    <UiInput v-model="query" icon="search" placeholder="Buscar plato (2 letras)" aria-label="Buscar plato" type="search" />
    <UiTabs
      v-model="filter"
      variant="segmented"
      block
      label="Filtrar platos"
      :items="[{ value: 'all', label: 'Todos' }, { value: 'off', label: 'Agotados', count: offCount }]"
    />
    </div>

    <div v-if="status === 'pending' && !menu" class="flex flex-col gap-2">
      <UiSkeleton v-for="n in 6" :key="n" class="h-16" />
    </div>
    <UiEmptyState
      v-else-if="!visible.length"
      icon="search"
      :title="filter === 'off' ? 'Nada agotado por ahora.' : 'No hay platos con ese nombre.'"
    />
    <ul v-else class="divide-y divide-line" role="list">
      <li v-for="r in visible" :key="r.id" class="flex min-h-16 items-center gap-3 py-2">
        <div class="min-w-0 flex-1">
          <p :class="['truncate text-[17px] font-bold', !r.available && 'text-ink-muted line-through decoration-2']">{{ r.name }}</p>
          <p :class="['text-sm', !r.available ? 'font-bold text-danger-fg' : 'text-ink-muted']">{{ statusText(r) }}</p>
        </div>
        <UiNumberInput
          v-if="r.portionsLeft !== null"
          :model-value="r.portionsLeft"
          :min="0"
          :max="999"
          :aria-label="`Porciones de ${r.name}`"
          :disabled="busy[r.id]"
          @update:model-value="setPortions(r, $event)"
        />
        <UiSwitch
          v-else
          :model-value="!r.available"
          tone="danger"
          label="Agotado"
          :disabled="busy[r.id] || r.unavailableReason === 'retired'"
          @update:model-value="setSoldOut(r, $event)"
        />
      </li>
    </ul>
  </div>
</template>
