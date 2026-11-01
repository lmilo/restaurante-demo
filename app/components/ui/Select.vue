<script setup lang="ts">
/**
 * Selector nativo con estilo del sistema (el nativo es el más accesible y en celular abre el
 * selector del sistema operativo).
 *
 *   <UiField label="Estación"><UiSelect v-model="stationId" :options="stations.map(s => ({ value: s.id, label: s.name }))" /></UiField>
 */
defineOptions({ inheritAttrs: false })
const props = defineProps<{ options: { value: string | number; label: string; disabled?: boolean }[]; placeholder?: string; invalid?: boolean }>()
const model = defineModel<string | number | null>()
const field = useFieldContext()
const isInvalid = computed(() => props.invalid || field?.invalid.value)
</script>

<template>
  <div class="relative">
    <select
      v-bind="$attrs"
      :id="($attrs.id as string) ?? field?.id"
      v-model="model"
      :aria-invalid="isInvalid || undefined"
      :aria-describedby="field?.describedBy.value"
      :class="[
        'block h-tap w-full appearance-none rounded-control border-[1.5px] bg-surface pl-3.5 pr-11 text-base text-ink',
        'focus:outline-none focus-visible:border-focus focus-visible:shadow-[0_0_0_3px_color-mix(in_oklch,var(--focus),transparent_70%)]',
        isInvalid ? 'border-danger' : 'border-line-strong'
      ]"
    >
      <option v-if="placeholder" :value="null" disabled>{{ placeholder }}</option>
      <option v-for="o in options" :key="o.value" :value="o.value" :disabled="o.disabled">{{ o.label }}</option>
    </select>
    <Icon name="lucide:chevron-down" class="pointer-events-none absolute right-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
  </div>
</template>
