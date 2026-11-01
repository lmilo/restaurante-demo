/**
 * Páginas placeholder de la fase 1: solo prueban que la API responde.
 * Las UIs reales (fases 2–3) reemplazan estas páginas.
 */
export function useApiProbe(url: string) {
  const state = reactive({ loading: true, status: 0, data: null as unknown, error: '' })
  onMounted(async () => {
    try {
      const res = await fetch(url, { credentials: 'include' })
      state.status = res.status
      state.data = await res.json()
    } catch (e) {
      state.error = String(e)
    } finally {
      state.loading = false
    }
  })
  return state
}
