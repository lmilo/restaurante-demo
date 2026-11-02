import type { AdminSettings } from '~~/shared/types/api'

/** Ajustes del restaurante (GET/PATCH /api/admin/settings). `patch` devuelve los ajustes ya guardados. */
export function useAdminSettings() {
  const { api } = useApi()
  async function fetchSettings() {
    const r = await api('/api/admin/settings', { toast: false })
    return r
  }
  async function saveSettings(body: object) {
    const r = await api('/api/admin/settings', { method: 'PATCH', body, toast: false })
    return r
  }
  const data = ref<AdminSettings | null>(null)
  const loading = ref(true)
  const error = ref<string | null>(null)
  async function load() {
    error.value = null
    try {
      const r = await fetchSettings()
      data.value = r
    } catch (e) {
      error.value = (e as Error).message
    } finally {
      loading.value = false
    }
  }
  async function patch(body: object) {
    const r: AdminSettings = await saveSettings(body)
    data.value = r
    return r
  }
  onMounted(load)
  return { data, loading, error, load, patch }
}
