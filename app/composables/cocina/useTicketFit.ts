import type { Ref } from 'vue'

/**
 * Reparto de tickets en columnas tipo periódico, sin scroll. Cada ticket, en orden de llegada, va a
 * la columna más baja (empate: la de la izquierda): el más viejo queda arriba a la izquierda y los
 * nuevos entran al final. Posiciones absolutas con `transform`, así los demás se reacomodan con
 * transición (FLIP) cuando uno sale.
 *
 * Un ticket nunca pierde platos: si es más alto que la pantalla toma 2, 3… columnas contiguas y sus
 * platos fluyen entre ellas (`span`). Si aun ocupando todas no cabe (pedido enorme en una TV de
 * 1366×768), se marca `clipped`: el ticket se corta a la altura de la pantalla y lista al pie los
 * platos que siguen, por nombre. Nada desaparece en silencio.
 *
 * Si no caben todos: compacta en pasos sin bajar la letra (nivel 0 → 1 → 2) y lo que aún no cabe
 * pasa a la cola; la cola es el final de la fila (orden estricto) con una excepción: un ticket
 * prioritario (con ALERGIA) nunca espera en la cola si hay forma de mostrarlo. Primero se prueba en
 * los huecos que quedan tras el corte; si no cabe, cede su lugar el ticket normal más reciente (uno a
 * uno) y, solo si ni solo cabe, se ensancha (más columnas = más bajo).
 * El tanteo ocurre en microtareas, antes de pintar: no se ve.
 */
export interface Slot {
  x: number
  y: number
  span: number
  dense: boolean
  clipped: boolean
}

export function useTicketFit(area: Ref<HTMLElement | null>, keys: Ref<string[]>, isPriority: (key: string) => boolean = () => false, minColumn = 290, gap = 18) {
  const level = ref<0 | 1 | 2>(0)
  const columns = ref(4)
  const colWidth = ref(minColumn)
  const limit = ref(0)
  const slots = shallowRef(new Map<string, Slot>())
  /** Columnas que toma cada ticket mientras se mide (el render las usa para medir la altura real) */
  const spans = shallowRef(new Map<string, number>())
  /** Tickets que ni en todas las columnas caben: modificadores a la letra del plato, sin versalitas */
  const dense = shallowRef(new Set<string>())
  /** Tickets que quedan en la cola (no están en `slots`) */
  const queuedKeys = shallowRef(new Set<string>())
  /** Mientras mide, nadie se recorta: la altura medida tiene que ser la natural */
  const measuring = ref(false)

  let running = false
  let again = false

  function measureColumns() {
    const w = area.value?.clientWidth ?? 0
    if (!w) return
    columns.value = Math.max(1, Math.min(6, Math.floor((w + gap) / (minColumn + gap))))
    colWidth.value = Math.floor((w - gap * (columns.value - 1)) / columns.value)
    limit.value = area.value?.clientHeight ?? 0
  }

  function widthOf(span: number) {
    return span * colWidth.value + (span - 1) * gap
  }

  function heights() {
    const map = new Map<string, number>()
    area.value?.querySelectorAll<HTMLElement>('[data-key]').forEach((el) => map.set(el.dataset.key!, el.offsetHeight))
    return map
  }

  function place(evicted: Set<string> = new Set()) {
    const max = limit.value + 1
    const h = heights()
    const colH = Array.from({ length: columns.value }, () => 0)
    const next = new Map<string, Slot>()
    const grow = new Map<string, number>()
    const densify = new Set<string>()
    const queued = new Set<string>()
    let stopped = false
    for (const key of keys.value) {
      if (evicted.has(key)) {
        stopped = true
        queued.add(key)
        continue
      }
      // Tras el primer corte solo se intenta colocar lo prioritario, en los huecos que queden
      if (stopped && !isPriority(key)) {
        queued.add(key)
        continue
      }
      const height = h.get(key) ?? 0
      const span = Math.min(spans.value.get(key) ?? 1, columns.value)
      // Más alto que la pantalla: pide más columnas (el contenido total se reparte entre ellas)
      if (height > max && span < columns.value) {
        grow.set(key, Math.min(columns.value, Math.max(span + 1, Math.ceil((height * span) / max))))
      }
      // La primera franja de `span` columnas contiguas que quede más arriba (empate: la izquierda)
      let col = 0
      let y = Number.POSITIVE_INFINITY
      for (let c = 0; c + span <= columns.value; c++) {
        const top = Math.max(...colH.slice(c, c + span))
        if (top < y) {
          y = top
          col = c
        }
      }
      const tooTall = height > max
      if (tooTall && span >= columns.value && !dense.value.has(key)) densify.add(key)
      if (y + height > max && !(y === 0 && tooTall)) {
        stopped = true
        queued.add(key)
        continue
      }
      next.set(key, { x: col * (colWidth.value + gap), y, span, dense: dense.value.has(key), clipped: tooTall && span >= columns.value && dense.value.has(key) })
      for (let c = col; c < col + span; c++) colH[c] = y + height + gap
    }
    return { next, queued, grow, densify }
  }

  async function fit() {
    if (running) {
      again = true
      return
    }
    running = true
    measuring.value = true
    try {
      do {
        again = false
        measureColumns()
        queuedKeys.value = new Set()
        let result = place()
        for (const lv of [0, 1, 2] as const) {
          level.value = lv
          spans.value = new Map()
          dense.value = new Set()
          // Ensancha los tickets que no caben en alto hasta que quepan (como mucho, todas las columnas);
          // si ni así, los condensa una vez más antes de recortarlos
          for (let round = 0; round <= columns.value + 1; round++) {
            await nextTick()
            result = place()
            if (!result.grow.size && !result.densify.size) break
            spans.value = new Map([...spans.value, ...result.grow])
            dense.value = new Set([...dense.value, ...result.densify])
          }
          // Compacta también si hay un ticket recortado, no solo si hay cola
          if (!result.queued.size && ![...result.next.values()].some((s) => s.clipped)) break
        }
        // Un ticket con alergia en la cola: cede el lugar el ticket normal más reciente, uno a uno, hasta que entre.
        // Si ni solo cabe, se ensancha (más columnas = más bajo) y se vuelve a medir.
        const evicted = new Set<string>()
        const stuck = () => [...result.queued].some((k) => isPriority(k) && !evicted.has(k))
        while (stuck()) {
          const victim = [...keys.value].reverse().find((k) => result.next.has(k) && !isPriority(k))
          if (!victim) break
          evicted.add(victim)
          result = place(evicted)
        }
        for (let round = 0; stuck() && round < columns.value; round++) {
          const wide = [...result.queued].filter((k) => isPriority(k) && (spans.value.get(k) ?? 1) < columns.value)
          if (!wide.length) break
          spans.value = new Map([...spans.value, ...wide.map((k) => [k, (spans.value.get(k) ?? 1) + 1] as const)])
          await nextTick()
          result = place(evicted)
        }
        spans.value = new Map([...result.next].map(([k, s]) => [k, s.span]))
        dense.value = new Set([...result.next].filter(([, s]) => s.dense).map(([k]) => k))
        slots.value = result.next
        queuedKeys.value = result.queued
        await nextTick()
      } while (again)
    } finally {
      running = false
      measuring.value = false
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

  return { level, columns, colWidth, limit, slots, spans, dense, queuedKeys, measuring, widthOf, fit, schedule }
}
