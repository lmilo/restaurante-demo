<script setup lang="ts">
/**
 * Pesos COP enteros → "$ 18.000" con cifras tabulares (no "bailan" al cambiar).
 * `display` usa la fuente display del bar (precio grande en la carta, como en los pósteres del bar).
 * `strike` para el precio de un producto agotado o de una cortesía (el precio de carta que no se cobra).
 *
 *   <UiMoney :value="order.totals.total" class="text-3xl font-black" />
 *   <UiMoney :value="p.price" display :strike="!p.available" />
 */
const props = defineProps<{ value: number | null | undefined; display?: boolean; strike?: boolean; compact?: boolean; signed?: boolean }>()

const text = computed(() => {
  const v = props.value
  const base = props.compact ? formatMoneyCompact(v) : formatMoney(v)
  return props.signed && v && v > 0 ? `+${base}` : base
})
</script>

<template>
  <span data-money :class="['whitespace-nowrap', display && 'font-display fw-display', strike && 'line-through decoration-2']">
    <s v-if="strike" class="sr-only">Precio anterior</s>{{ text }}
  </span>
</template>
