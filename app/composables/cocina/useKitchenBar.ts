/**
 * Piezas de la barra oculta de la TV de cocina: actividad (mostrar/ocultar), estación recordada
 * en el aparato y destino seguro de «Volver al admin».
 */

export const KDS_STATION_KEY = 'kds:station'
/** Segundos sin actividad antes de ocultar la barra */
export const KDS_BAR_IDLE_MS = 3000

/** Estación recordada en este aparato (slug). Compartida entre la barra y /cocina */
export function useRememberedStation() {
  const slug = useState<string | null>('kds-station', () => null)
  function load() {
    try {
      slug.value = localStorage.getItem(KDS_STATION_KEY) || null
    } catch {
      // Sin almacenamiento (modo privado o bloqueado): la TV sigue sin recordar
    }
    return slug.value
  }
  function remember(next: string) {
    slug.value = next
    try {
      localStorage.setItem(KDS_STATION_KEY, next)
    } catch {
      // Sin localStorage la TV no recuerda la estación elegida
    }
  }
  return { slug, load, remember }
}

/** Solo rutas internas: `?from=` no debe poder sacar al admin a otro sitio */
export function safeFrom(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  return raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\') ? raw : null
}

/**
 * Visible al mover el mouse, tocar o pulsar una tecla; se oculta tras KDS_BAR_IDLE_MS.
 * `hold` (diálogo abierto, selector enfocado) la mantiene a la vista.
 */
export function useIdleVisibility(hold: Ref<boolean>) {
  // Estado compartido: el layout muestra el cursor mientras la barra está a la vista
  const visible = useState('kds-bar-visible', () => false)
  let timer: ReturnType<typeof setTimeout> | null = null

  function schedule() {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      if (hold.value) return schedule()
      visible.value = false
    }, KDS_BAR_IDLE_MS)
  }
  function poke() {
    visible.value = true
    schedule()
  }
  const events = ['mousemove', 'pointerdown', 'touchstart', 'keydown'] as const
  onMounted(() => {
    for (const e of events) window.addEventListener(e, poke, { passive: true })
  })
  onBeforeUnmount(() => {
    for (const e of events) window.removeEventListener(e, poke)
    if (timer) clearTimeout(timer)
  })
  return { visible, poke }
}
