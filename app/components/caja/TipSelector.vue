<script setup lang="ts">
import { selectOnFocus } from '~/composables/caja/payment'
/**
 * Propina voluntaria (Ley 1935, art. 4 y SIC): tres opciones del mismo tamaño, peso y color.
 * Nada preseleccionado: mientras no se elige, el modelo es null y Cobrar queda deshabilitado.
 * Se calcula sobre la base sin INC y no hace parte de la base del INC.
 */
import type { TipChoice } from '~/composables/caja/payment'

const props = defineProps<{ suggested: number; room: number; legend?: string }>()
const model = defineModel<TipChoice | null>({ default: null })

const other = ref<number | null>(null)
const otherError = computed(() => {
  if (model.value?.kind !== 'other') return null
  if (model.value.amount !== null && model.value.amount > props.room) return `El tope es ${formatMoney(props.room)} (10 % de la base sin INC).`
  return null
})

function pick(kind: 'suggested' | 'other' | 'none') {
  model.value = kind === 'other' ? { kind, amount: other.value } : { kind }
}
watch(other, (v) => {
  if (model.value?.kind === 'other') model.value = { kind: 'other', amount: v }
})

const options = computed(() => [
  { kind: 'suggested' as const, words: ['10 % ·', formatMoney(props.suggested)] },
  { kind: 'other' as const, words: ['Otro', 'valor'] },
  { kind: 'none' as const, words: ['Sin', 'propina'] }
])
const unset = computed(() => model.value === null)
</script>

<template>
  <fieldset class="min-w-0">
    <legend class="mb-2 flex w-full items-baseline justify-between gap-3">
      <span class="text-[15px] font-bold">Propina voluntaria</span>
      <span class="text-sm text-ink-muted" :class="unset && 'font-semibold text-warning-fg'">{{ unset ? 'Pregunta al cliente y elige una opción' : 'Fuera de la base del INC' }}</span>
    </legend>
    <div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Propina voluntaria">
      <button
        v-for="o in options"
        :key="o.kind"
        type="button"
        role="radio"
        :aria-checked="model?.kind === o.kind"
        class="inline-flex min-h-tap items-center justify-center gap-1.5 rounded-control px-2 text-center text-[15px] font-bold leading-tight transition-[background-color,box-shadow] duration-(--dur-fast) focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
        :class="model?.kind === o.kind ? 'bg-action text-on-action' : 'bg-surface text-ink shadow-[inset_0_0_0_2px_var(--line-strong)] hover:bg-surface-2'"
        @click="pick(o.kind)"
      >
        <Icon v-if="model?.kind === o.kind" name="lucide:check" class="size-5 shrink-0" aria-hidden="true" />
        <span class="flex flex-wrap justify-center gap-x-1"><span v-for="(w, n) in o.words" :key="n" class="whitespace-nowrap">{{ w }}</span></span>
      </button>
    </div>
    <div v-if="model?.kind === 'other'" class="mt-3">
      <UiField label="Valor de la propina" :error="otherError" hint="Pesos, sin decimales">
        <UiNumberInput v-model="other" money :step="1000" :min="0" :invalid="!!otherError" class="w-full" @focus="selectOnFocus" />
      </UiField>
    </div>
    <p v-if="legend" class="mt-2 text-xs leading-snug text-ink-muted">{{ legend }}</p>
  </fieldset>
</template>
