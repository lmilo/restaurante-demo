/**
 * Acceso al CRUD del admin. Nada se borra: "retirar" es `active: false` (docs/API.md §10).
 * `call` no muestra toast por sí solo: cada formulario decide cómo mostrar el error (en el campo
 * o en un aviso), y el éxito se confirma con un toast desde el formulario.
 */
import type { ApiError } from '~/composables/useApi'
import type { ApiResponse } from '~~/shared/types/api'

// Tipos derivados de los handlers de server/api/admin (docs/UI.md §6): si el backend cambia, cambian solos
type Item<T> = T extends readonly (infer U)[] ? U : never
export type Station = Item<ApiResponse<'/api/admin/stations'>>
export type Category = Item<ApiResponse<'/api/admin/categories'>>
export type AdminProduct = Item<ApiResponse<'/api/admin/products'>>
export type ModifierGroup = Item<ApiResponse<'/api/admin/modifier-groups'>>
export type Modifier = Item<ModifierGroup['modifiers']>
export type QuickNote = Item<ApiResponse<'/api/admin/quick-notes'>>
export type AdminTable = Item<ApiResponse<'/api/admin/tables'>>
export type AdminUser = Item<ApiResponse<'/api/admin/users'>>

export function useAdmin() {
  const { api, toApiError } = useApi()

  // Una función por lista, con el resultado en una const (trampa de TS, docs/UI.md §6)
  const lists = {
    async stations() { const r = await api('/api/admin/stations', { toast: false }); return r },
    async categories() { const r = await api('/api/admin/categories', { toast: false }); return r },
    async products() { const r = await api('/api/admin/products', { toast: false }); return r },
    async modifierGroups() { const r = await api('/api/admin/modifier-groups', { toast: false }); return r },
    async quickNotes() { const r = await api('/api/admin/quick-notes', { toast: false }); return r },
    async tables() { const r = await api('/api/admin/tables', { toast: false }); return r },
    async users() { const r = await api('/api/admin/users', { toast: false }); return r }
  }

  /** Crear o editar. Nadie usa la respuesta: la lista se recarga después */
  async function send(method: 'POST' | 'PATCH', url: string, body?: object): Promise<void> {
    await api(url, { method, body, toast: false })
  }
  return { lists, send, toApiError }
}

export type AdminLists = ReturnType<typeof useAdmin>['lists']

/** Lista con estados de carga, error y vacío. `useAdminList((l) => l.categories)`: el tipo sale del handler */
export function useAdminList<Row>(pick: (lists: AdminLists) => () => Promise<readonly Row[]>) {
  const { lists, toApiError } = useAdmin()
  const items = shallowRef<Row[]>([])
  const loading = ref(true)
  const error = ref<string | null>(null)
  const loader = pick(lists)
  async function load() {
    error.value = null
    try {
      const rows = await loader()
      items.value = [...rows]
    } catch (e) {
      error.value = (e as ApiError).message ?? toApiError(e).message
    } finally {
      loading.value = false
    }
  }
  onMounted(load)
  return { items, loading, error, load }
}

/** Mensajes de error del servidor en español para códigos conocidos del admin */
export const ADMIN_ERRORS: Record<string, string> = {
  label_taken: 'Ya existe una mesa con ese nombre.',
  cannot_demote_self: 'No puedes quitarte a ti mismo el rol de administrador.',
  invalid_pin: 'El PIN debe tener 4 dígitos.',
  invalid_min_max: 'El mínimo no puede ser mayor que el máximo.',
  invalid_thresholds: 'El umbral de atención debe ser menor que el de tarde.',
  last_station: 'No puedes quitar la última estación activa: el restaurante necesita al menos una.',
  station_in_use: 'Esa estación aún tiene productos o categorías. Reasígnalos primero.',
  station_has_pending: 'Esa estación tiene pedidos sin recoger. Espera a que salgan.',
  station_inactive: 'Esa estación está inactiva. Reactívala o elige otra.',
  station_name_taken: 'Ya existe una estación con ese nombre.',
  station_required: 'Elige una estación (barra o cocina).',
  validation_error: 'Revisa los campos marcados.'
}
export const adminErrorText = (e: ApiError) => ADMIN_ERRORS[e.code] ?? e.message
