<script setup lang="ts">
/**
 * Carta del cliente (QR): crema, una columna de máx. 560 px centrada, franja de talavera arriba.
 * Sin registro, sin cookies de seguimiento, sin pop-ups. La marca la pone la página con
 * useTenantBrand().setBrand(menu.tenant.brand).
 */
useSurfaceRoot('carta')
</script>

<template>
  <div class="min-h-dvh bg-bg">
    <div class="talavera h-3.5 w-full" aria-hidden="true" />
    <div class="mx-auto w-full max-w-[560px] px-4 pb-10">
      <slot />
    </div>
  </div>
</template>

<style scoped>
/* Franja de azulejo: rombos talavera sobre crema, dibujados con CSS (sin imagen) */
.talavera {
  background-color: var(--talavera-600);
  background-image:
    radial-gradient(circle at 50% 50%, var(--crema-100) 0 2px, transparent 2.5px),
    linear-gradient(45deg, transparent 42%, var(--talavera-300) 42% 58%, transparent 58%),
    linear-gradient(-45deg, transparent 42%, var(--talavera-300) 42% 58%, transparent 58%);
  background-size: 14px 14px;
}
</style>
