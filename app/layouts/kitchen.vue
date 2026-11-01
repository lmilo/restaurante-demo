<script setup lang="ts">
/**
 * TV de cocina: pantalla completa, siempre oscura, sin chrome ni controles (solo lectura).
 * Margen de 24 px por el overscan de las TVs. Pide wake lock para que la pantalla no se apague.
 * La barra de estado inferior (conexión, "actualizado hace N s") la pinta la página.
 */
useSurfaceRoot('cocina')
useHead({ title: 'Cocina' })

let lock: { release: () => Promise<void> } | null = null
async function keepAwake() {
  try {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    lock = (await nav.wakeLock?.request('screen')) ?? null
  } catch {
    // Sin permiso o sin soporte: la TV debe configurarse sin protector de pantalla
  }
}
function onVisible() {
  if (document.visibilityState === 'visible') void keepAwake()
}
onMounted(() => {
  void keepAwake()
  document.addEventListener('visibilitychange', onVisible)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisible)
  void lock?.release()
})
</script>

<template>
  <div class="h-dvh overflow-hidden bg-bg p-6 text-ink">
    <slot />
  </div>
</template>
