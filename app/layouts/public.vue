<script setup lang="ts">
/**
 * Carta del cliente (QR y pública): arena, una columna de máx. 560 px centrada, guirnalda de
 * bombillos arriba con los colores de marca del tenant.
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
      <!-- Firma del producto: en todos los planes, sin ajuste para quitarla -->
      <ProductoFirma variant="pedidos" class="mt-8" />
    </div>
  </div>
</template>

<style scoped>
/*
 * Guirnalda dibujada con CSS (sin imagen), con los colores de marca del tenant: fondo en el
 * principal, bombillos en el acento y el cable a medio camino entre los dos. Sin marca cae en
 * los neutros de Otra Ronda.
 */
.guirnalda {
  --bulb: var(--tenant-accent, var(--gris-300));
  background-color: var(--brand);
  background-image:
    radial-gradient(circle at 50% 62%, var(--bulb) 0 3px, transparent 3.5px),
    linear-gradient(to bottom, transparent 30%, color-mix(in oklab, var(--brand), var(--bulb)) 30% 38%, transparent 38%);
  background-size: 18px 16px, 100% 16px;
}
</style>
