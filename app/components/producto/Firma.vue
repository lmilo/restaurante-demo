<script setup lang="ts">
/**
 * Firma de Otra Ronda dentro de una superficie DEL BAR (login con bar resuelto, carta QR y carta pública).
 * Solo usa tokens del bar (gris del bar, fuente mono del bar): nunca --or-* ni el carbón.
 * Va en todos los planes y no tiene ajuste para quitarla (_producto/PLANES.md).
 *
 *   <ProductoFirma />                  // «OTRA RONDA»  (pie del login)
 *   <ProductoFirma variant="pedidos" /> // «Pedidos con Otra Ronda»  (pie de la carta)
 */
withDefaults(defineProps<{ variant?: 'login' | 'pedidos' }>(), { variant: 'login' })
</script>

<template>
  <p class="firma flex items-center justify-center gap-1.5 font-mono text-[12px] leading-none text-ink-subtle" data-test="firma-otra-ronda">
    <ProductoIsotipo class="h-4" />
    <span v-if="variant === 'pedidos'">Pedidos con Otra Ronda</span>
    <span v-else class="uppercase tracking-[0.08em]">Otra Ronda</span>
  </p>
</template>

<style scoped>
.firma {
  /* La cifra del isotipo se recorta con el fondo de la superficie del bar */
  --iso-glyph: var(--bg);
}
</style>
