<script setup lang="ts">
/** Campo del código de 6 dígitos: grande, monoespaciado, solo números (acepta «123 456» pegado) */
defineProps<{ invalid?: boolean }>()
const model = defineModel<string>({ default: '' })
const field = useFieldContext()

function onInput(e: Event) {
  const el = e.target as HTMLInputElement
  model.value = el.value.replace(/\D/g, '').slice(0, 6)
  el.value = model.value
}
</script>

<template>
  <input
    :id="field?.id"
    :value="model"
    type="text"
    inputmode="numeric"
    autocomplete="one-time-code"
    maxlength="7"
    placeholder="······"
    :aria-invalid="invalid || field?.invalid.value || undefined"
    :aria-describedby="field?.describedBy.value"
    :class="[
      'code-input block h-[68px] w-full rounded-control border-[1.5px] bg-surface text-center text-ink placeholder:text-ink-subtle',
      'transition-[border-color,box-shadow] duration-(--dur-fast) ease-out',
      'focus:outline-none focus-visible:border-focus focus-visible:shadow-[0_0_0_3px_color-mix(in_oklch,var(--focus),transparent_70%)]',
      invalid || field?.invalid.value ? 'border-danger' : 'border-line-strong'
    ]"
    @input="onInput"
  >
</template>

<style scoped>
.code-input {
  font-family: var(--font-mono);
  font-size: 34px;
  font-weight: 700;
  letter-spacing: 0.35em;
  /* El espaciado deja aire tras el último dígito: se compensa a la izquierda para centrar */
  padding-left: 0.35em;
  font-variant-numeric: tabular-nums;
}
</style>
