<script setup lang="ts">
/**
 * Mapa de mesas + recordatorios "sin recoger" + cuentas en barra (a nombre, sin mesa) + pedidos
 * para llevar (LAYOUT.md §Mapa de mesas y §Cuentas en barra).
 */
import type { OpenOrderSummary, TableView } from '~~/shared/types/api'
import type { BarTab } from '~/composables/mesera/useMeseraNavigation'

type Overdue = { orderId: string; tableId: string | null; label: string; minutes: number; items: { id: string }[] }

const props = defineProps<{
  tables: TableView[]
  takeaways: OpenOrderSummary[]
  tabs: BarTab[]
  overdue: Overdue[]
  queuedByTable: Record<string, number>
  loading: boolean
}>()
const emit = defineEmits<{ table: [t: TableView]; takeaway: [o: OpenOrderSummary]; newTakeaway: []; tab: [t: BarTab]; newTab: []; overdue: [o: Overdue] }>()

const TAB_STATE: Record<string, { icon: string; text: string; cls: string }> = {
  pidio_cuenta: { icon: 'receipt-text', text: 'Cuenta', cls: 'bg-table-bill border-brand' },
  en_cocina: { icon: 'hourglass', text: 'Preparando', cls: 'bg-table-kitchen border-warning-fg' },
  ocupada: { icon: 'martini', text: 'Abierta', cls: 'bg-table-busy border-action' },
  libre: { icon: 'martini', text: 'Abierta', cls: 'bg-table-busy border-action' }
}

// El orden imita el plano: filas por posición vertical, de izquierda a derecha dentro de la fila
const ordered = computed(() =>
  [...props.tables].sort((a, b) => Math.round(a.posY / 20) - Math.round(b.posY / 20) || a.posX - b.posX)
)
const labelById = computed(() => new Map(props.tables.map((t) => [t.id, t.label])))
const overdueByTable = computed(() => new Map(props.overdue.filter((o) => o.tableId).map((o) => [o.tableId!, o.minutes])))
const shown = computed(() => props.overdue.slice(0, 2))
const hidden = computed(() => props.overdue.length - shown.value.length)
const busyCount = computed(() => props.tables.filter((t) => t.state !== 'libre').length)
const { paused, reason: pausedReason } = useAccountPaused()
// Con la cuenta pausada solo se puede seguir lo ya abierto: una mesa libre no se abre
const blocked = (t: TableView) => paused.value && t.state === 'libre' && !t.parentTableId
const overdueByOrder = computed(() => new Map(props.overdue.map((o) => [o.orderId, o.minutes])))
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="overdue.length" class="flex flex-col gap-2" aria-live="polite">
      <UiBanner
        v-for="o in shown"
        :key="o.orderId"
        tone="warning"
        icon="timer"
        :title="`${o.label} lleva ${o.minutes} min sin recoger`"
        :description="`${o.items.length} ${o.items.length === 1 ? 'producto sigue' : 'productos siguen'} en preparación`"
        @click="emit('overdue', o)"
      />
      <UiBanner v-if="hidden > 0" tone="warning" compact :title="`+${hidden} ${hidden === 1 ? 'mesa' : 'mesas'} sin recoger`" />
    </div>

    <UiBanner v-if="paused" tone="danger" icon="pause" compact :title="pausedReason" />

    <div v-if="loading" class="grid grid-cols-3 gap-3">
      <UiSkeleton v-for="n in 9" :key="n" class="h-[88px]" />
    </div>
    <template v-else>
      <UiEmptyState v-if="!tables.length" icon="armchair" title="Aún no hay mesas." description="El administrador las crea en Admin › Mesas. Mientras tanto puedes tomar pedidos para llevar." />
      <!-- Las mesas ya son el contenido: el «todo tranquilo» va en una línea, no como bloque vacío encima -->
      <p v-else-if="!paused && !busyCount && !takeaways.length && !tabs.length" class="flex items-center gap-2 text-[15px] text-ink-muted">
        <Icon name="lucide:armchair" class="size-4 shrink-0" aria-hidden="true" />Todo tranquilo por ahora. Toca una mesa para abrir un pedido.
      </p>
      <section aria-labelledby="barra-title" class="flex flex-col gap-2" data-demo="bar-tabs">
        <h2 id="barra-title" class="caps text-sm font-extrabold text-ink-muted">Barra · cuentas a nombre</h2>
        <ul v-if="tabs.length" class="grid grid-cols-2 gap-2" role="list">
          <li v-for="b in tabs" :key="b.order.id" class="flex">
            <button
              type="button"
              :class="[
                'min-h-tap flex w-full min-w-0 flex-col items-start gap-0.5 rounded-control border-2 px-3 py-2 text-left focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                overdueByOrder.has(b.order.id) ? 'border-[3px] border-warning bg-warning-bg' : TAB_STATE[b.state]!.cls
              ]"
              :aria-label="`Barra, ${b.tabName}: ${TAB_STATE[b.state]!.text}`"
              @click="emit('tab', b)"
            >
              <span class="w-full truncate text-[16px] font-extrabold">{{ b.tabName }}</span>
              <span class="flex w-full flex-wrap items-center justify-between gap-x-2 text-sm font-bold text-ink-muted">
                <span class="inline-flex items-center gap-1 whitespace-nowrap">
                  <Icon :name="`lucide:${overdueByOrder.has(b.order.id) ? 'timer' : TAB_STATE[b.state]!.icon}`" class="size-4" aria-hidden="true" />
                  {{ overdueByOrder.has(b.order.id) ? `${overdueByOrder.get(b.order.id)} min` : TAB_STATE[b.state]!.text }}
                </span>
                <UiMoney v-if="b.order.total" :value="b.order.total" class="text-ink" />
              </span>
            </button>
          </li>
        </ul>
        <p v-else class="text-[15px] text-ink-muted">Sin cuentas en barra. Ábrelas con «En barra».</p>
      </section>

      <ul class="grid grid-cols-3 gap-3" role="list">
        <li v-for="t in ordered" :key="t.id" class="flex">
          <MeseraTableCard
            class="w-full"
            :table="t"
            :overdue-minutes="overdueByTable.get(t.id) ?? null"
            :disabled="blocked(t)"
            :queued="queuedByTable[t.id] ?? 0"
            :parent-label="t.parentTableId ? `Mesa ${labelById.get(t.parentTableId) ?? ''}` : null"
            @select="emit('table', t)"
          />
        </li>
      </ul>

      <section aria-labelledby="llevar-title" class="flex flex-col gap-2">
        <h2 id="llevar-title" class="caps text-sm font-extrabold text-ink-muted">Para llevar</h2>
        <ul v-if="takeaways.length" class="flex flex-wrap gap-2" role="list">
          <li v-for="o in takeaways" :key="o.id">
            <button
              type="button"
              class="min-h-tap inline-flex items-center gap-2 rounded-control border-2 border-action bg-table-busy px-4 text-[15px] font-bold focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
              @click="emit('takeaway', o)"
            >
              <Icon name="lucide:shopping-bag" class="size-4" aria-hidden="true" />
              #L-{{ o.number }}
              <span v-if="o.kitchenState === 'en_cocina'" class="font-semibold text-ink-muted">· preparando</span>
            </button>
          </li>
        </ul>
        <p v-else class="text-[15px] text-ink-muted">Sin pedidos para llevar.</p>
      </section>
    </template>

    <div class="sticky bottom-0 -mx-4 bg-bg/95 px-4 pb-4 pt-2 backdrop-blur pb-safe">
      <div class="flex gap-2">
        <UiButton class="min-w-0 flex-1" size="lg" icon="martini" variant="secondary" data-demo="new-tab" :disabled="paused" @click="emit('newTab')">En barra</UiButton>
        <UiButton class="min-w-0 flex-1" size="lg" icon="shopping-bag" variant="secondary" data-demo="new-takeaway" :disabled="paused" @click="emit('newTakeaway')">Para llevar</UiButton>
      </div>
    </div>
  </div>
</template>
