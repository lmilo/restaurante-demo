import { useAdmin } from '~/composables/admin/useAdmin'
import type { AdminSettings } from '~~/shared/types/api'

/** Ajustes del restaurante (GET/PATCH /api/admin/settings). `patch` devuelve los ajustes ya guardados. */
export function useAdminSettings() {
  const { get, send } = useAdmin()
  const data = ref<AdminSettings | null>(null)
  const loading = ref(true)
  const error = ref<string | null>(null)
  async function load() {
    error.value = null
    try {
      data.value = await get<AdminSettings>('/api/admin/settings')
    } catch (e) {
      error.value = (e as Error).message
    } finally {
      loading.value = false
    }
  }
  async function patch(body: object) {
    const r = await send<AdminSettings>('PATCH', '/api/admin/settings', body)
    data.value = r
    return r
  }
  onMounted(load)
  return { data, loading, error, load, patch }
}
