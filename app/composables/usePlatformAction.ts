/**
 * Estado de una acción del panel (guardar, revocar…): `busy` bloquea el doble clic, `error` y `notice`
 * se pintan en regiones aria-live. `run` devuelve el resultado, o undefined si falló (el error ya quedó en `error`).
 */
export function usePlatformAction() {
  const busy = ref(false)
  const error = ref<string | null>(null)
  const notice = ref<string | null>(null)

  async function run<T>(fn: () => Promise<T>, okMessage?: string): Promise<T | undefined> {
    if (busy.value) return undefined
    busy.value = true
    error.value = null
    notice.value = null
    try {
      const r = await fn()
      if (okMessage) notice.value = okMessage
      return r
    } catch (e) {
      error.value = platformErrorText(e)
      return undefined
    } finally {
      busy.value = false
    }
  }
  return { busy, error, notice, run }
}
