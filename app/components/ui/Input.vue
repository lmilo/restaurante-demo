<script setup lang="ts">
/**
 * Campo de texto de 48 px. Dentro de <UiField> se conecta solo; fuera, pasa `aria-label`.
 *
 *   <UiInput v-model="q" icon="search" placeholder="Buscar (2 letras)" aria-label="Buscar plato" />
 */
defineOptions({ inheritAttrs: false })
const props = defineProps<{ icon?: string; invalid?: boolean; type?: string }>()
const model = defineModel<string | number | null>()
const field = useFieldContext()
const isInvalid = computed(() => props.invalid || field?.invalid.value)
</script>

<template>
  <div class="relative">
    <Icon v-if="icon" :name="`lucide:${icon}`" class="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
    <input
      v-bind="$attrs"
      :id="($attrs.id as string) ?? field?.id"
      v-model="model"
      :type="type ?? 'text'"
      :aria-invalid="isInvalid || undefined"
      :aria-describedby="field?.describedBy.value"
      :aria-required="field?.required.value || undefined"
      :class="[
        'block h-tap w-full rounded-control border-[1.5px] bg-surface px-3.5 text-base text-ink placeholder:text-ink-subtle',
        'transition-[border-color,box-shadow] duration-(--dur-fast) ease-out',
        'focus:outline-none focus-visible:border-focus focus-visible:shadow-[0_0_0_3px_color-mix(in_oklch,var(--focus),transparent_70%)]',
        'disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-muted',
        icon && 'pl-11',
        isInvalid ? 'border-danger' : 'border-line-strong'
      ]"
    />
  </div>
</template>
