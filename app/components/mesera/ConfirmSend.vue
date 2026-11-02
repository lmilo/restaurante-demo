<script setup lang="ts">
/**
 * Confirmación grande de mesa (LAYOUT.md §Confirmación): pantalla completa, última barrera contra
 * enviar a la mesa equivocada. Número de mesa a 96 px, alergias repetidas en rojo, nota general.
 */
import type { CartLine } from '~/composables/mesera/useCart'

const props = defineProps<{
  /** "7" o "Para llevar" */
  label: string
  isTakeaway: boolean
  lines: CartLine[]
  total: number
  sending: boolean
  /** Mesa nueva: comensales opcionales (la orden se abre con este envío) */
  /** La cuenta ya se pidió: enviar platos nuevos la reabre en caja */
  billRequested?: boolean
  askGuests?: boolean
  maxGuests?: number
}>()
const note = defineModel<string>('note', { default: '' })
const guests = defineModel<number | null>('guests', { default: null })
const emit = defineEmits<{ back: []; send: []; qty: [id: string, qty: number]; remove: [id: string] }>()

const NOTE_CHIPS = ['Cliente con afán', 'Cumpleaños', 'Todo junto']
const count = computed(() => props.lines.reduce((a, l) => a + l.qty, 0))
const held = computed(() => props.lines.filter((l) => l.course === 2).reduce((a, l) => a + l.qty, 0))
const allergies = computed(() => props.lines.filter((l) => l.allergyNote))

function toggleChip(text: string) {
  const parts = note.value.split(' · ').filter(Boolean)
  note.value = (parts.includes(text) ? parts.filter((p) => p !== text) : [...parts, text]).join(' · ').slice(0, 200)
}
const chipOn = (text: string) => note.value.split(' · ').includes(text)

function lineDetail(l: CartLine) {
  return [
    ...l.modifiers.map((m) => m.name),
    ...l.quickNotes.map((q) => q.text),
    ...(l.notes ? [`"${l.notes}"`] : []),
    ...(l.seat ? [`puesto ${l.seat}`] : []),
    ...(l.course === 2 ? ['fuerte, en espera'] : [])
  ].join(' · ')
}
</script>

<template>
  <div class="fixed inset-0 z-50 flex flex-col bg-bg" role="dialog" aria-modal="true" aria-label="Confirmar pedido">
    <div class="flex-1 overflow-y-auto overscroll-contain px-4 pt-6">
      <div class="mx-auto flex max-w-[560px] flex-col gap-4">
        <div class="text-center">
          <p class="caps text-sm font-extrabold tracking-[0.2em] text-ink-muted">{{ isTakeaway ? 'PEDIDO' : 'MESA' }}</p>
          <p :class="['font-extrabold leading-none text-action tabular', isTakeaway ? 'text-5xl' : 'text-[96px]']">{{ isTakeaway ? 'Para llevar' : label }}</p>
          <p class="mt-2 text-lg font-bold">
            {{ count }} {{ count === 1 ? 'plato' : 'platos' }}<span v-if="held"> · {{ held }} en espera</span> · <UiMoney :value="total" />
          </p>
        </div>

        <UiBanner
          v-if="billRequested"
          tone="warning"
          icon="receipt-text"
          title="La cuenta ya se pidió; al enviar se reabre."
          description="Caja verá la cuenta con los platos nuevos y el total cambia."
        />

        <UiAllergyBlock v-for="l in allergies" :key="`a-${l.id}`" :note="l.allergyNote" :item="l.name" :seat="l.seat" />

        <ul class="divide-y divide-line rounded-card border border-line bg-surface" role="list">
          <li v-for="l in lines" :key="l.id" class="flex items-center gap-2 px-3 py-2">
            <div class="min-w-0 flex-1">
              <p class="text-[17px] font-bold leading-tight">{{ l.qty }} {{ l.name }}</p>
              <p v-if="lineDetail(l)" class="text-sm text-ink-muted">{{ lineDetail(l) }}</p>
            </div>
            <div class="inline-flex items-center rounded-control border border-line-strong">
              <UiIconButton icon="minus" :label="`Quitar uno de ${l.name}`" size="md" @click="emit('qty', l.id, l.qty - 1)" />
              <span class="w-6 text-center font-extrabold tabular" aria-hidden="true">{{ l.qty }}</span>
              <UiIconButton icon="plus" :label="`Agregar uno de ${l.name}`" size="md" @click="emit('qty', l.id, l.qty + 1)" />
            </div>
            <UiIconButton icon="trash-2" :label="`Quitar ${l.name}`" variant="danger" @click="emit('remove', l.id)" />
          </li>
        </ul>

        <UiField v-if="askGuests" label="Comensales" hint="Opcional. Ayuda a repartir los puestos y a medir el ticket promedio.">
          <UiNumberInput v-model="guests" :min="1" :max="Math.max(30, maxGuests ?? 0)" />
        </UiField>

        <section class="flex flex-col gap-2" aria-labelledby="note-title">
          <h2 id="note-title" class="text-[17px] font-extrabold">Nota para toda la orden</h2>
          <div class="flex flex-wrap gap-2">
            <UiChip v-for="c in NOTE_CHIPS" :key="c" :pressed="chipOn(c)" @update:pressed="toggleChip(c)">{{ c }}</UiChip>
          </div>
          <UiTextarea v-model="note" :rows="2" :maxlength="200" placeholder="Algo que cocina deba saber de toda la orden…" aria-label="Nota general de la orden" />
        </section>
        <div class="h-2" />
      </div>
    </div>

    <div class="pb-safe border-t border-line bg-surface px-4 pt-3">
      <div class="mx-auto flex max-w-[560px] gap-3 pb-4">
        <UiButton variant="secondary" size="lg" class="shrink-0 px-4" :disabled="sending" @click="emit('back')">Seguir pidiendo</UiButton>
        <UiButton size="lg" class="min-w-0 flex-1" icon="send" data-demo="send-order" :loading="sending" loading-text="Enviando…" :disabled="!lines.length" @click="emit('send')">Enviar a cocina</UiButton>
      </div>
    </div>
  </div>
</template>
