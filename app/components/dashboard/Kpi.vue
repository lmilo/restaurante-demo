<script setup lang="ts">
/**
 * KPI del dueño: etiqueta arriba (14 px), cifra a 36 px y variación con flecha + signo + palabra
 * (nunca solo verde/rojo). `pct` null = sin dato para comparar.
 */
const props = defineProps<{
  label: string
  value: string
  loading?: boolean
  pct?: number | null
  /** Contra qué se compara, p. ej. "promedio de 7 días a esta hora" */
  against?: string
  sub?: string
  icon?: string
}>()

const delta = computed(() => {
  if (props.pct == null) return null
  const p = props.pct
  const abs = Math.abs(p).toLocaleString('es-CO', { maximumFractionDigits: 1 })
  if (p === 0) return { text: `Igual que el ${props.against}`, icon: 'minus', cls: 'text-ink-muted' }
  return p > 0
    ? { text: `+${abs} % vs. ${props.against}`, icon: 'trending-up', cls: 'text-success-fg' }
    : { text: `−${abs} % vs. ${props.against}`, icon: 'trending-down', cls: 'text-danger-fg' }
})
</script>

<template>
  <UiCard class="h-full">
    <p class="flex items-center gap-2 text-sm font-bold text-ink-muted">
      <Icon v-if="icon" :name="`lucide:${icon}`" class="size-4" aria-hidden="true" />{{ label }}
    </p>
    <UiSkeleton v-if="loading" class="mt-2 block h-9 w-40" />
    <p v-else class="tabular mt-1 text-3xl font-extrabold">{{ value }}</p>
    <p v-if="!loading && delta" :class="['mt-1.5 flex items-center gap-1.5 text-sm font-semibold', delta.cls]">
      <Icon :name="`lucide:${delta.icon}`" class="size-4 shrink-0" aria-hidden="true" />{{ delta.text }}
    </p>
    <p v-else-if="!loading && against" class="mt-1.5 text-sm text-ink-muted">Sin promedio para comparar todavía.</p>
    <p v-if="!loading && sub" class="mt-0.5 text-sm text-ink-muted">{{ sub }}</p>
  </UiCard>
</template>
