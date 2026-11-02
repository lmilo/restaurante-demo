/** Ancho en px de un elemento, reactivo (para dibujar el SVG a su tamaño real y no escalar el texto) */
export function useElementWidth(target: Ref<HTMLElement | null>, fallback = 640) {
  const width = ref(fallback)
  let observer: ResizeObserver | null = null
  onMounted(() => {
    if (!target.value) return
    width.value = target.value.clientWidth || fallback
    observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (w) width.value = Math.floor(w)
    })
    observer.observe(target.value)
  })
  onBeforeUnmount(() => observer?.disconnect())
  return width
}
