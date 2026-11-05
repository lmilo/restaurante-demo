<script setup lang="ts">
/**
 * TV de cocina: pantalla completa, siempre oscura, sin chrome (solo lectura). Los únicos controles
 * son los de <CocinaTopBar>, una barra que aparece con la actividad y se oculta sola.
 * Margen de 24 px por el overscan de las TVs. Pide wake lock para que la pantalla no se apague.
 * La barra de estado inferior (conexión, "actualizado hace N s") la pinta la página.
 */
useSurfaceRoot('cocina')
useHead({ title: 'Cocina' })
// Dentro de un marco de /demo la TV es solo una vista: sin barra
const inDemoFrame = computed(() => !!useDemoFrame().value)
const barVisible = useState('kds-bar-visible', () => false)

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
  <div :class="['flex h-dvh flex-col gap-3 overflow-hidden bg-bg p-6 text-ink', barVisible && 'cursor-auto']">
    <SharedAccountBanner v-if="!inDemoFrame" class="shrink-0" />
    <div class="min-h-0 flex-1"><slot /></div>
    <CocinaTopBar v-if="!inDemoFrame" />
  </div>
</template>
