<script setup lang="ts">
/** Barra fija abajo con el resumen del pedido; abre la hoja del pedido. Solo aparece con algo en el carrito. */
defineProps<{ units: number; total: number }>()
defineEmits<{ open: [] }>()
</script>

<template>
  <div class="pb-safe pointer-events-none fixed inset-x-0 bottom-0 z-30 px-4 pb-4">
    <div class="mx-auto max-w-[560px]">
      <UiButton block size="lg" icon="shopping-basket" class="pointer-events-auto shadow-lg" data-demo="carta-cart-open" @click="$emit('open')">
        <span class="flex w-full items-center justify-between gap-3">
          <span>Ver mi pedido · {{ units }} {{ units === 1 ? 'producto' : 'productos' }}</span>
          <UiMoney :value="total" class="tabular" />
        </span>
      </UiButton>
    </div>
  </div>
</template>
