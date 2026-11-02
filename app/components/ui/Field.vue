<script setup lang="ts">
/**
 * Campo con etiqueta siempre visible arriba (nunca solo placeholder), ayuda y error debajo.
 * El control de adentro toma id, aria-describedby y aria-invalid solo.
 *
 *   <UiField label="Nota para cocina" hint="Máx. 80 caracteres" :error="errors.note">
 *     <UiTextarea v-model="note" :maxlength="80" placeholder="Escribe algo para la barra o la cocina…" />
 *   </UiField>
 */
const props = defineProps<{ label: string; hint?: string; error?: string | null; required?: boolean; hideLabel?: boolean }>()

const id = useId()
const hintId = `${id}-hint`
const errorId = `${id}-error`

provide(FIELD_KEY, {
  id,
  describedBy: computed(() => [props.error ? errorId : null, props.hint ? hintId : null].filter(Boolean).join(' ') || undefined),
  invalid: computed(() => !!props.error),
  required: computed(() => !!props.required)
})
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="id" :class="['text-[15px] font-bold leading-tight text-ink', hideLabel && 'sr-only']">
      {{ label }}
      <span v-if="required" class="font-semibold text-ink-muted">(obligatorio)</span>
    </label>
    <slot />
    <p v-if="error" :id="errorId" class="flex items-start gap-1.5 text-sm font-semibold text-danger-fg">
      <Icon name="lucide:circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
      {{ error }}
    </p>
    <p v-if="hint" :id="hintId" class="text-sm text-ink-muted">{{ hint }}</p>
  </div>
</template>
