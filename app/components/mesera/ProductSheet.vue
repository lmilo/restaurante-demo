<script setup lang="ts">
/**
 * Hoja del producto (LAYOUT.md §Hoja de notas y modificadores): obligatorios arriba, notas rápidas,
 * nota libre (80), CAJA DE ALERGIA aparte y destacada, puesto, cantidad, cuándo sale y cortesía.
 * El botón dice qué falta.
 */
import type { CompReason } from '~~/shared/types'
import { lineUnitPrice, newLine, type CartLine, type MenuProduct } from '~/composables/mesera/useCart'

const props = defineProps<{ product: MenuProduct | null; editing?: CartLine | null; defaultSeat: number | null; maxSeats: number }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ submit: [line: CartLine] }>()

const ALLERGENS = ['Maní', 'Mariscos', 'Lácteos', 'Gluten', 'Huevo']

const qty = ref(1)
const course = ref<'1' | '2'>('1')
const seat = ref<string>('')
const picked = ref<Record<string, string[]>>({})
const quick = ref<string[]>([])
const notes = ref('')
const allergyChips = ref<string[]>([])
const otherAllergy = ref(false)
const allergyText = ref('')
const isComp = ref(false)
const compReason = ref<CompReason | null>(null)
const compNote = ref('')

function reset() {
  const e = props.editing
  qty.value = e?.qty ?? 1
  course.value = String(e?.course ?? 1) as '1' | '2'
  seat.value = (e ? e.seat : props.defaultSeat) ? String(e ? e.seat : props.defaultSeat) : ''
  picked.value = {}
  for (const m of e?.modifiers ?? []) (picked.value[m.groupId] ??= []).push(m.id)
  quick.value = e?.quickNotes.map((q) => q.id) ?? []
  notes.value = e?.notes ?? ''
  const parts = (e?.allergyNote ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  allergyChips.value = parts.filter((s) => ALLERGENS.includes(s))
  const rest = parts.filter((s) => !ALLERGENS.includes(s))
  allergyText.value = rest.join(', ')
  otherAllergy.value = rest.length > 0
  isComp.value = !!e?.comp
  compReason.value = e?.comp?.reason ?? null
  compNote.value = e?.comp?.note ?? ''
}
watch(open, (o) => o && reset(), { immediate: true })

const groups = computed(() => props.product?.modifierGroups ?? [])
const selectedCount = (gid: string) => picked.value[gid]?.length ?? 0

function toggleMod(g: { id: string; maxSelect: number }, id: string) {
  const cur = picked.value[g.id] ?? []
  if (cur.includes(id)) picked.value = { ...picked.value, [g.id]: cur.filter((x) => x !== id) }
  else if (g.maxSelect === 1) picked.value = { ...picked.value, [g.id]: [id] }
  else if (cur.length < g.maxSelect) picked.value = { ...picked.value, [g.id]: [...cur, id] }
}

const missing = computed(() => groups.value.find((g) => selectedCount(g.id) < g.minSelect))
const compMissing = computed(() => {
  if (!isComp.value) return null
  if (!compReason.value) return 'Elige el motivo de la cortesía'
  if (compReason.value === 'otro' && compNote.value.trim().length < 3) return 'Escribe el motivo de la cortesía'
  return null
})
const allergyNote = computed(() => [...allergyChips.value, ...(otherAllergy.value && allergyText.value.trim() ? [allergyText.value.trim()] : [])].join(', '))

const selectedMods = computed(() =>
  groups.value.flatMap((g) => g.modifiers.filter((m) => picked.value[g.id]?.includes(m.id)).map((m) => ({ id: m.id, groupId: g.id, name: m.name, priceDelta: m.priceDelta })))
)
const draft = computed<CartLine | null>(() => {
  const p = props.product
  if (!p) return null
  const base = props.editing ?? newLine(p, null)
  return {
    ...base,
    qty: qty.value,
    seat: seat.value ? Number(seat.value) : null,
    course: Number(course.value) as 1 | 2,
    modifiers: selectedMods.value,
    quickNotes: p.quickNotes.filter((q) => quick.value.includes(q.id)).map((q) => ({ id: q.id, text: q.text })),
    notes: notes.value.trim(),
    allergyNote: allergyNote.value,
    comp: isComp.value && compReason.value ? { reason: compReason.value, note: compNote.value.trim() } : null
  }
})
const total = computed(() => (draft.value && !draft.value.comp ? lineUnitPrice(draft.value) * qty.value : 0))

const seatOptions = computed(() => [
  { value: '', label: 'Compartido (toda la mesa)' },
  ...Array.from({ length: Math.max(props.maxSeats, 2) }, (_, i) => ({ value: String(i + 1), label: `Puesto ${i + 1}` }))
])

function submit() {
  if (!draft.value || missing.value || compMissing.value) return
  emit('submit', draft.value)
  open.value = false
}
</script>

<template>
  <UiSheet v-model:open="open" :title="product?.name ?? ''" :description="product ? formatMoney(product.price) : ''">
    <div v-if="product" class="flex flex-col gap-5 pb-2">
      <p v-if="product.description" class="text-[15px] text-ink-muted">{{ product.description }}</p>

      <section v-for="g in groups" :key="g.id" class="flex flex-col gap-2" :aria-labelledby="`g-${g.id}`">
        <div class="flex items-baseline justify-between gap-2">
          <h3 :id="`g-${g.id}`" class="text-[17px] font-extrabold">{{ g.name }}</h3>
          <span :class="['text-sm font-bold', g.minSelect >= 1 && selectedCount(g.id) < g.minSelect ? 'text-danger-fg' : 'text-ink-muted']">
            {{ g.minSelect >= 1 ? 'Obligatorio · ' : '' }}{{ g.maxSelect === 1 ? 'Elige 1' : `Elige hasta ${g.maxSelect}` }}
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
            @click="toggleMod(g, m.id)"
          >
            <span class="flex items-center gap-1.5">
              <Icon v-if="picked[g.id]?.includes(m.id)" name="lucide:check" class="size-4 shrink-0" aria-hidden="true" />{{ m.name }}
            </span>
            <span v-if="m.priceDelta" class="text-sm font-semibold tabular">{{ m.priceDelta > 0 ? '+' : '' }}{{ formatMoney(m.priceDelta) }}</span>
          </button>
        </div>
      </section>

      <section v-if="product.quickNotes.length" class="flex flex-col gap-2" aria-labelledby="qn-title">
        <h3 id="qn-title" class="text-[17px] font-extrabold">Notas rápidas</h3>
        <div class="flex min-w-0 flex-wrap gap-2">
          <UiChip
            v-for="q in product.quickNotes"
            :key="q.id"
            :pressed="quick.includes(q.id)"
            @update:pressed="(v: boolean) => (quick = v ? [...quick, q.id] : quick.filter((x) => x !== q.id))"
          ><span class="min-w-0 [overflow-wrap:anywhere] py-2 text-left">{{ q.text }}</span></UiChip>
        </div>
      </section>

      <UiField label="Nota libre" hint="Máximo 80 caracteres. La TV la muestra grande.">
        <UiTextarea v-model="notes" :rows="2" :maxlength="80" placeholder="Escribe algo para la barra o la cocina…" />
      </UiField>

      <section class="flex flex-col gap-3 rounded-card border-2 border-danger bg-danger-bg/50 p-3" aria-labelledby="allergy-title">
        <h3 id="allergy-title" class="flex items-center gap-2 text-[17px] font-extrabold text-danger-fg">
          <Icon name="lucide:shield-alert" class="size-6 shrink-0" aria-hidden="true" />
          Alergia · va aparte, en rojo en la TV
        </h3>
        <div class="flex flex-wrap gap-2">
          <UiChip
            v-for="a in ALLERGENS"
            :key="a"
            tone="danger"
            :pressed="allergyChips.includes(a)"
            @update:pressed="(v: boolean) => (allergyChips = v ? [...allergyChips, a] : allergyChips.filter((x) => x !== a))"
          >{{ a }}</UiChip>
          <UiChip tone="danger" v-model:pressed="otherAllergy">Otra…</UiChip>
        </div>
        <UiInput v-if="otherAllergy" v-model="allergyText" placeholder="¿A qué es alérgico?" aria-label="Otra alergia" maxlength="60" />
      </section>

      <section class="grid grid-cols-2 gap-3">
        <UiField label="Puesto">
          <UiSelect v-model="seat" :options="seatOptions" />
        </UiField>
        <UiField
          label="Cantidad"
          :hint="product.portionsLeft !== null && qty <= product.portionsLeft ? `Quedan ${product.portionsLeft}` : undefined"
          :error="product.portionsLeft !== null && qty > product.portionsLeft ? `Solo ${product.portionsLeft === 1 ? 'queda 1' : `quedan ${product.portionsLeft}`}: baja la cantidad.` : undefined"
        >
          <UiNumberInput v-model="qty" :min="1" :max="50" />
        </UiField>
      </section>

      <section class="flex flex-col gap-2" aria-labelledby="course-title">
        <h3 id="course-title" class="text-[17px] font-extrabold">Cuándo sale</h3>
        <UiTabs
          v-model="course"
          variant="segmented"
          block
          label="Cuándo sale"
          :items="[{ value: '1', label: 'Ya' }, { value: '2', label: 'Después' }]"
        />
        <p v-if="course === '2'" class="flex items-center gap-1.5 text-sm font-semibold text-ink-muted">
          <Icon name="lucide:hourglass" class="size-4" aria-hidden="true" />
          Queda en espera hasta que toques «Pedir lo que espera».
        </p>
      </section>

      <!-- Cortesía (LAYOUT.md §Cortesía): promos de regalo, partido, la casa -->
      <section class="flex flex-col gap-3 rounded-card border-[1.5px] border-line-strong p-3" aria-labelledby="comp-title">
        <div class="flex items-center justify-between gap-3">
          <h3 id="comp-title" class="flex items-center gap-2 text-[17px] font-extrabold">
            <Icon name="lucide:gift" class="size-5 shrink-0 text-action" aria-hidden="true" />Cortesía
          </h3>
          <UiSwitch v-model="isComp" label="Dar de cortesía" data-demo="comp-toggle" />
        </div>
        <p class="text-sm text-ink-muted">{{ isComp ? 'Se prepara igual, se cobra $ 0 y queda quién la dio.' : 'Promo del día, partido o cortesía de la casa.' }}</p>
        <SharedCompPicker v-if="isComp" v-model:reason="compReason" v-model:note="compNote" />
      </section>
    </div>

    <template #footer>
      <UiButton block size="lg" :disabled="!!missing || !!compMissing" :icon="missing || compMissing ? undefined : editing ? 'check' : isComp ? 'gift' : 'plus'" data-demo="product-submit" @click="submit">
        {{ missing ? `Falta: ${missing.name.toLowerCase()}` : compMissing ?? `${editing ? 'Guardar cambios' : isComp ? 'Agregar de cortesía' : 'Agregar'} · ${formatMoney(total)}` }}
      </UiButton>
    </template>
  </UiSheet>
</template>
