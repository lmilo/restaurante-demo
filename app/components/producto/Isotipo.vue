<script setup lang="ts">
/**
 * Isotipo de Otra Ronda: un tiquete con «+1». Geometría de _producto/_branding/logo/isotipo.svg.
 * El cuerpo toma `currentColor` y la cifra `--iso-glyph` (el fondo sobre el que se pinta), así el
 * mismo dibujo sirve en el gris del bar (firma) y en el carbón del producto (class="text-[var(--or-accent)]").
 * Alto por clase: <ProductoIsotipo class="h-4" />
 */
</script>

<template>
  <svg viewBox="0 0 56 64" class="inline-block h-4 w-auto shrink-0" aria-hidden="true" focusable="false">
    <path d="M0,7 Q0,0 7,0 H49 Q56,0 56,7 V64 L50.40,59 L44.80,64 L39.20,59 L33.60,64 L28.00,59 L22.40,64 L16.80,59 L11.20,64 L5.60,59 L0.00,64 Z" fill="currentColor" />
    <path transform="translate(10.90 39)" d="M7.08 -1.86V-7.38H1.86V-10.92H7.08V-16.44H10.92V-10.92H16.14V-7.38H10.92V-1.86ZM19.02 0V-3.63H24.66V-17.67H24.39L20.13 -12.09L17.25 -14.34L22.26 -20.94H29.16V-3.63H33.6V0Z" style="fill: var(--iso-glyph, #F7F5F0)" />
  </svg>
</template>
