<script setup lang="ts">
/**
 * Texto largo con contador opcional. La nota libre de la mesera va con :maxlength="80"
 * (a 3 m de la TV más no se lee).
 */
defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{ rows?: number; maxlength?: number; invalid?: boolean }>(), { rows: 2 })
const model = defineModel<string | null>()
const field = useFieldContext()
const isInvalid = computed(() => props.invalid || field?.invalid.value)
const length = computed(() => model.value?.length ?? 0)
</script>

<template>
  <div class="relative">
    <textarea
      v-bind="$attrs"
      :id="($attrs.id as string) ?? field?.id"
      v-model="model"
      :rows="rows"
      :maxlength="maxlength"
      :aria-invalid="isInvalid || undefined"
      :aria-describedby="field?.describedBy.value"
      :class="[
        'block min-h-tap w-full resize-y rounded-control border-[1.5px] bg-surface px-3.5 py-3 text-base leading-snug text-ink placeholder:text-ink-subtle',
        'focus:outline-none focus-visible:border-focus focus-visible:shadow-[0_0_0_3px_color-mix(in_oklch,var(--focus),transparent_70%)]',
        maxlength && 'pb-7',
        isInvalid ? 'border-danger' : 'border-line-strong'
      ]"
    />
    <span v-if="maxlength" class="tabular pointer-events-none absolute bottom-2 right-3 text-xs text-ink-muted" aria-hidden="true">
      {{ length }}/{{ maxlength }}
    </span>
  </div>
</template>
