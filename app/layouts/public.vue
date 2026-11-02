<script setup lang="ts">
/**
 * Carta del cliente (QR): arena, una columna de máx. 560 px centrada, guirnalda de bombillos arriba
 * (la de la terraza de Comal Azul).
 * Sin registro, sin cookies de seguimiento, sin pop-ups. La marca la pone la página con
 * useTenantBrand().setBrand(menu.tenant.brand).
 */
useSurfaceRoot('carta')
</script>

<template>
  <div class="min-h-dvh bg-bg">
    <div class="guirnalda h-4 w-full" aria-hidden="true" />
    <div class="mx-auto w-full max-w-[560px] px-4 pb-10">
      <slot />
    </div>
  </div>
</template>

<style scoped>
/* Guirnalda: bombillos pola sobre selva con el cable en comal, dibujada con CSS (sin imagen) */
.guirnalda {
  background-color: var(--selva-600);
  background-image:
    radial-gradient(circle at 50% 62%, var(--pola-500) 0 3px, transparent 3.5px),
    linear-gradient(to bottom, transparent 30%, var(--comal-500) 30% 38%, transparent 38%);
  background-size: 18px 16px, 100% 16px;
}
</style>
