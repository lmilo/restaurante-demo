<script setup lang="ts">
/**
 * Numérico con stepper "− N +" (botones de 44–48 px). Para porciones ("quedan N"), comensales,
 * partes iguales. Con `money` acepta pesos enteros y muestra separador de miles mientras no se edita.
 *
 *   <UiNumberInput v-model="portions" :min="0" :max="99" aria-label="Porciones de quesadillas" />
 *   <UiField label="Base del turno"><UiNumberInput v-model="float" money :step="10000" /></UiField>
 */
defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{ min?: number; max?: number; step?: number; money?: boolean; invalid?: boolean; disabled?: boolean }>(), {
  min: 0,
  max: Number.MAX_SAFE_INTEGER,
  step: 1
})
const model = defineModel<number | null>({ default: null })
const field = useFieldContext()
const focused = ref(false)
const isInvalid = computed(() => props.invalid || field?.invalid.value)

const display = computed(() => {
  if (model.value === null || model.value === undefined) return ''
  return props.money && !focused.value ? formatNumber(model.value) : String(model.value)
})

function clamp(n: number) {
  return Math.min(props.max, Math.max(props.min, Math.round(n)))
}
function onInput(e: Event) {
  const digits = (e.target as HTMLInputElement).value.replace(/[^\d-]/g, '')
  model.value = digits === '' ? null : clamp(Number(digits))
}
/**
 * Con `money` el texto cambia al enfocar ("200.000" → "200000") y ese re-render borra cualquier
 * selección hecha antes: se selecciona todo después, para que lo tecleado reemplace la base.
 */
async function onFocus(e: FocusEvent) {
  focused.value = true
  if (!props.money) return
  const el = e.target as HTMLInputElement
  await nextTick()
  if (document.activeElement === el) el.select()
}
function bump(dir: 1 | -1) {
  model.value = clamp((model.value ?? props.min) + dir * props.step)
}
</script>

<template>
  <div
    :class="[
      'inline-flex h-tap items-stretch overflow-hidden rounded-control border-[1.5px] bg-surface',
      'focus-within:border-focus focus-within:shadow-[0_0_0_3px_color-mix(in_oklch,var(--focus),transparent_70%)]',
      isInvalid ? 'border-danger' : 'border-line-strong',
      disabled && 'bg-surface-2'
    ]"
  >
    <button
      type="button"
      class="inline-flex w-12 items-center justify-center text-ink hover:bg-surface-2 disabled:text-ink-muted disabled:hover:bg-transparent"
      :disabled="disabled || (model ?? min) <= min"
      :aria-label="`Restar ${step}`"
      @click="bump(-1)"
    >
      <Icon name="lucide:minus" class="size-5" aria-hidden="true" />
    </button>
    <input
      v-bind="$attrs"
      :id="($attrs.id as string) ?? field?.id"
      :value="display"
      inputmode="numeric"
      :disabled="disabled"
      :aria-invalid="isInvalid || undefined"
      :aria-describedby="field?.describedBy.value"
      :class="['tabular w-16 min-w-0 flex-1 border-x border-line bg-transparent text-center text-lg font-bold text-ink focus:outline-none', money && 'w-32']"
      @input="onInput"
      @focus="onFocus"
      @blur="focused = false"
    />
    <button
      type="button"
      class="inline-flex w-12 items-center justify-center text-ink hover:bg-surface-2 disabled:text-ink-muted disabled:hover:bg-transparent"
      :disabled="disabled || (model ?? min) >= max"
      :aria-label="`Sumar ${step}`"
      @click="bump(1)"
    >
      <Icon name="lucide:plus" class="size-5" aria-hidden="true" />
    </button>
  </div>
</template>
