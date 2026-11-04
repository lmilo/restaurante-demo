<script setup lang="ts">
/**
 * Detalle del producto: foto grande, descripción completa, alérgenos y opciones. Con `ordering`
 * (carta de mesa con pedido por QR) las opciones se eligen, hay nota y cantidad, y el botón agrega al pedido.
 */
import type { PublicMenuResponse } from '~~/shared/types/api'
import { allergenIcon } from '~/composables/carta/allergenIcon'
import { QR_NOTE_MAX, type NewQrCartLine } from '~/composables/carta/useQrCart'

type Product = PublicMenuResponse['categories'][number]['products'][number]

const props = defineProps<{ product: Product | null; mode: 'table' | 'public'; ordering?: boolean; unitsLeft?: number }>()
const emit = defineEmits<{ add: [line: NewQrCartLine] }>()
const open = defineModel<boolean>('open', { default: false })
// Se conserva el último plato para que la hoja no quede vacía mientras anima el cierre
const shown = ref<Product | null>(props.product)
watch(
  () => props.product,
  (p) => p && (shown.value = p)
)
const sold = computed(() => shown.value && !shown.value.available)
// Una foto que no carga (clon sin las fotos del local) no deja un hueco roto: se oculta
const failed = ref<string | null>(null)
const closeLabel = 'Cerrar'

// --- Pedido (solo con `ordering`) ---
const qty = ref(1)
const note = ref('')
const picked = ref<Record<string, string[]>>({})
watch(open, (o) => {
  if (!o) return
  qty.value = 1
  note.value = ''
  picked.value = {}
})
// Otro plato en la misma hoja (el estado se reinicia al abrirla, pero la hoja puede cambiar de plato en vivo)
watch(() => props.product?.id, () => { picked.value = {} })

const room = computed(() => Math.max(0, props.unitsLeft ?? 20))
const maxQty = computed(() => {
  const portions = shown.value?.portionsLeft
  return Math.max(1, Math.min(room.value, portions ?? Infinity))
})
watch(maxQty, (m) => { if (qty.value > m) qty.value = m })
const selectedCount = (gid: string) => picked.value[gid]?.length ?? 0
function toggle(g: { id: string; maxSelect: number }, id: string) {
  const cur = picked.value[g.id] ?? []
  if (cur.includes(id)) picked.value = { ...picked.value, [g.id]: cur.filter((x) => x !== id) }
  else if (g.maxSelect === 1) picked.value = { ...picked.value, [g.id]: [id] }
  else if (cur.length < g.maxSelect) picked.value = { ...picked.value, [g.id]: [...cur, id] }
}
const missing = computed(() => shown.value?.modifierGroups.find((g) => selectedCount(g.id) < g.minSelect))
const chosen = computed(() =>
  (shown.value?.modifierGroups ?? []).flatMap((g) => g.modifiers.filter((m) => picked.value[g.id]?.includes(m.id)))
)
const unitPrice = computed(() => (shown.value?.price ?? 0) + chosen.value.reduce((n, m) => n + m.priceDelta, 0))
const canAdd = computed(() => !!shown.value && !sold.value && !missing.value && room.value > 0)
function add() {
  const p = shown.value
  if (!p || !canAdd.value) return
  emit('add', {
    productId: p.id,
    name: p.name,
    unitPrice: unitPrice.value,
    qty: qty.value,
    modifierIds: chosen.value.map((m) => m.id),
    modifierNames: chosen.value.map((m) => m.name),
    note: note.value.trim()
  })
  open.value = false
}
const addLabel = computed(() => {
  if (sold.value) return 'Agotado hoy'
  if (room.value <= 0) return 'Llegaste al máximo de 20 unidades'
  if (missing.value) return `Falta: ${missing.value.name.toLowerCase()}`
  return `Agregar · ${formatMoney(unitPrice.value * qty.value)}`
})</script>

<template>
  <UiSheet v-model:open="open" :title="shown?.name ?? ''" :description="sold ? 'Agotado hoy' : undefined">
    <div v-if="shown" class="flex flex-col gap-4">
      <div v-if="shown.imageUrl && failed !== shown.imageUrl" class="relative aspect-[16/10] w-full overflow-hidden rounded-card bg-surface-2">
        <img :src="shown.imageUrl" alt="" width="780" height="488" decoding="async" :class="['size-full object-cover', sold && 'opacity-80 grayscale-[.55]']" @error="failed = shown.imageUrl" />
        <span v-if="sold" class="stripe absolute inset-0" aria-hidden="true" />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <UiMoney :value="shown.price" display :strike="!!sold" :class="['text-3xl leading-none tracking-wide', sold ? 'text-ink-muted' : 'text-brand']" />
        <UiStatusBadge v-if="sold" status="soldout" />
        <UiStatusBadge v-else-if="shown.portionsLeft !== null" status="portions" :count="shown.portionsLeft" />
        <UiStatusBadge v-if="shown.isDaily" status="info" label="Del día" icon="chef-hat" />
      </div>
      <p v-if="shown.description" class="text-[15px] leading-relaxed text-ink">{{ shown.description }}</p>
      <section v-if="shown.allergens.length" aria-label="Alérgenos">
        <h3 class="caps mb-1.5 text-xs text-ink-muted">Contiene</h3>
        <ul class="flex flex-wrap gap-1.5">
          <li v-for="a in shown.allergens" :key="a"><UiStatusBadge status="allergen" :label="a.charAt(0).toUpperCase() + a.slice(1)" :icon="allergenIcon(a)" /></li>
        </ul>
      </section>
      <template v-if="ordering && !sold">
        <section v-for="g in shown.modifierGroups" :key="g.id" class="flex flex-col gap-2" :aria-labelledby="`g-${g.id}`">
          <div class="flex items-baseline justify-between gap-2">
            <h3 :id="`g-${g.id}`" class="text-[17px] font-extrabold">{{ g.name }}</h3>
            <span :class="['text-sm font-bold', g.minSelect >= 1 && selectedCount(g.id) < g.minSelect ? 'text-danger-fg' : 'text-ink-muted']">
              {{ g.minSelect >= 1 ? 'Obligatorio · ' : 'Opcional · ' }}{{ g.maxSelect === 1 ? 'elige 1' : `elige hasta ${g.maxSelect}` }}
            </span>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="m in g.modifiers"
              :key="m.id"
              type="button"
              :aria-pressed="picked[g.id]?.includes(m.id) ?? false"
              :class="[
                'min-h-tap flex items-center justify-between gap-2 rounded-control border-[1.5px] px-3 py-2 text-left text-[16px] font-bold transition-colors duration-(--dur-fast)',
                'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                picked[g.id]?.includes(m.id) ? 'border-action bg-action text-on-action' : 'border-line-strong bg-surface text-ink hover:bg-surface-2'
              ]"
              @click="toggle(g, m.id)"
            >
              <span class="flex items-center gap-1.5">
                <Icon v-if="picked[g.id]?.includes(m.id)" name="lucide:check" class="size-4 shrink-0" aria-hidden="true" />{{ m.name }}
              </span>
              <span v-if="m.priceDelta" class="text-sm font-semibold tabular">{{ m.priceDelta > 0 ? '+' : '' }}{{ formatMoney(m.priceDelta) }}</span>
            </button>
          </div>
        </section>
        <UiField label="Nota para la barra o la cocina" :hint="`Opcional. Máximo ${QR_NOTE_MAX} caracteres. Las alergias cuéntaselas también a tu mesera.`">
          <UiTextarea v-model="note" :rows="2" :maxlength="QR_NOTE_MAX" placeholder="Ej.: sin hielo" />
        </UiField>
        <UiField
          label="Cantidad"
          :hint="shown.portionsLeft !== null ? `Quedan ${shown.portionsLeft}` : undefined"
        >
          <UiNumberInput v-model="qty" :min="1" :max="maxQty" />
        </UiField>
      </template>
      <template v-else>
        <section v-for="g in shown.modifierGroups" :key="g.id" :aria-label="g.name">
          <h3 class="caps mb-1 text-xs text-ink-muted">{{ g.name }}{{ g.minSelect > 0 ? '' : ' · opcional' }}</h3>
          <p class="text-sm text-ink">
            <template v-for="(m, n) in g.modifiers" :key="m.id">
              {{ n ? ' · ' : '' }}{{ m.name }}<template v-if="m.priceDelta"> (+<UiMoney :value="m.priceDelta" />)</template>
            </template>
          </p>
        </section>
      </template>
      <p v-if="!ordering || sold" class="text-sm text-ink-muted">{{ mode === 'table' ? 'Para pedir, avísale a tu mesera.' : 'Pídelo en el local.' }}</p>
    </div>
    <template #footer>
      <div v-if="ordering" class="flex flex-col gap-2">
        <UiButton block size="lg" :disabled="!canAdd" :icon="canAdd ? 'plus' : undefined" data-demo="carta-add" @click="add">{{ addLabel }}</UiButton>
        <UiButton block variant="ghost" @click="open = false">{{ closeLabel }}</UiButton>
      </div>
      <UiButton v-else block size="lg" variant="secondary" @click="open = false">{{ closeLabel }}</UiButton>
    </template>
  </UiSheet>
</template>
