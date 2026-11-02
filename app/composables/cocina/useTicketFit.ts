import type { Ref } from 'vue'

/**
 * Reparto de tickets en columnas tipo periódico, sin scroll. Cada ticket, en orden de llegada, va a
 * la columna más baja (empate: la de la izquierda): el más viejo queda arriba a la izquierda y los
 * nuevos entran al final. Posiciones absolutas con `transform`, así los demás se reacomodan con
 * transición (FLIP) cuando uno sale.
 *
 * Si no cabe: compacta en pasos sin bajar la letra (nivel 0 → 1 → 2) y lo que aún no cabe pasa a la
 * cola; la cola siempre es el final de la fila (orden estricto). El tanteo ocurre en microtareas,
 * antes de pintar: no se ve.
 */
export interface Slot {
  x: number
  y: number
}

export function useTicketFit(area: Ref<HTMLElement | null>, keys: Ref<string[]>, minColumn = 290, gap = 18) {
  const level = ref<0 | 1 | 2>(0)
  const columns = ref(4)
  const colWidth = ref(minColumn)
  const slots = shallowRef(new Map<string, Slot>())
  const visible = ref(Number.POSITIVE_INFINITY)

  let running = false
  let again = false

  function measureColumns() {
    const w = area.value?.clientWidth ?? 0
    if (!w) return
    columns.value = Math.max(1, Math.min(6, Math.floor((w + gap) / (minColumn + gap))))
    colWidth.value = Math.floor((w - gap * (columns.value - 1)) / columns.value)
  }

  function heights() {
    const map = new Map<string, number>()
    area.value?.querySelectorAll<HTMLElement>('[data-key]').forEach((el) => map.set(el.dataset.key!, el.offsetHeight))
    return map
  }

  function place() {
    const limit = (area.value?.clientHeight ?? 0) + 1
    const h = heights()
    const colH = Array.from({ length: columns.value }, () => 0)
    const next = new Map<string, Slot>()
    let cut = keys.value.length
    for (const [i, key] of keys.value.entries()) {
      const height = h.get(key) ?? 0
      const col = colH.indexOf(Math.min(...colH))
      const y = colH[col]!
      // Un ticket más alto que toda la pantalla no cabe nunca: si tiene una columna vacía se queda ahí (recortado) en vez de bloquear la cola
      if (y + height > limit && !(y === 0 && height > limit)) {
        cut = i
        break
      }
      next.set(key, { x: col * (colWidth.value + gap), y })
      colH[col] = y + height + gap
    }
    return { next, cut }
  }

  async function fit() {
    if (running) {
      again = true
      return
    }
    running = true
    try {
      do {
        again = false
        measureColumns()
        visible.value = Number.POSITIVE_INFINITY
        let result = place()
        for (const lv of [0, 1, 2] as const) {
          level.value = lv
          await nextTick()
          result = place()
          if (result.cut === keys.value.length) break
        }
        slots.value = result.next
        visible.value = result.cut
        await nextTick()
      } while (again)
    } finally {
      running = false
    }
  }

  let ro: ResizeObserver | null = null
  let settle: ReturnType<typeof setTimeout> | null = null
  let delay: ReturnType<typeof setTimeout> | null = null
  let lastCount = 0

  /** Tras un cambio: mide ya; si salió un ticket, espera su fundido (220 ms) antes de reacomodar */
  function schedule() {
    const removed = keys.value.length < lastCount
    lastCount = keys.value.length
    if (delay) clearTimeout(delay)
    if (removed) delay = setTimeout(fit, 240)
    else void nextTick(fit)
    // Los colapsos de plato alteran alturas ~220 ms: vuelve a medir al asentarse
    if (settle) clearTimeout(settle)
    settle = setTimeout(fit, 360)
  }

  onMounted(() => {
    ro = new ResizeObserver(() => void fit())
    if (area.value) ro.observe(area.value)
    void document.fonts?.ready.then(fit)
    schedule()
  })
  onBeforeUnmount(() => {
    ro?.disconnect()
    if (settle) clearTimeout(settle)
    if (delay) clearTimeout(delay)
  })
  watch(() => keys.value.join(), schedule, { flush: 'post' })

  return { level, columns, colWidth, slots, visible, fit, schedule }
}
