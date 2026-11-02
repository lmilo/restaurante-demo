/**
 * Acceso al CRUD del admin. Nada se borra: "retirar" es `active: false` (docs/API.md §10).
 * `call` no muestra toast por sí solo: cada formulario decide cómo mostrar el error (en el campo
 * o en un aviso), y el éxito se confirma con un toast desde el formulario.
 */
import type { ApiError } from '~/composables/useApi'

export interface Station { id: string; name: string; sort: number }
export interface Category { id: string; name: string; sort: number; defaultStationId: string | null; active: boolean }
export interface AdminProduct {
  id: string; categoryId: string; name: string; description: string | null; allergens: string[]; price: number
  taxCode: 'INC8' | 'IVA19' | 'EXCL'; stationId: string | null; imageUrl: string | null; sort: number; sku: string | null
  isAvailable: boolean; portionsLeft: number | null; isDaily: boolean; modifierGroupIds: string[]
}
export interface Modifier { id: string; groupId: string; name: string; priceDelta: number; sort: number; active: boolean }
export interface ModifierGroup { id: string; name: string; minSelect: number; maxSelect: number; sort: number; active: boolean; modifiers: Modifier[] }
export interface QuickNote { id: string; text: string; scope: 'global' | 'category' | 'product'; categoryId: string | null; productId: string | null; sort: number; active: boolean }
export interface AdminTable { id: string; label: string; seats: number; shape: string; sort: number; qrToken: string; active: boolean }
export interface AdminUser { id: string; name: string; role: 'admin' | 'cajero' | 'mesero' | 'cocina'; active: boolean }

type Call = (url: string, opts?: Record<string, unknown>) => Promise<unknown>

export function useAdmin() {
  const { api, toApiError } = useApi()
  const call = api as unknown as Call
  async function get<T>(url: string): Promise<T> {
    return (await call(url, { toast: false })) as T
  }
  async function send<T>(method: 'POST' | 'PATCH', url: string, body?: object): Promise<T> {
    return (await call(url, { method, body, toast: false })) as T
  }
  return { get, send, toApiError }
}

/** Lista con estados de carga, error y vacío */
export function useAdminList<T>(url: string) {
  const { get, toApiError } = useAdmin()
  const items = ref<T[]>([]) as Ref<T[]>
  const loading = ref(true)
  const error = ref<string | null>(null)
  async function load() {
    error.value = null
    try {
      items.value = await get<T[]>(url)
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
  pin_taken: 'Ese PIN ya lo usa otra persona. Elige otro.',
  label_taken: 'Ya existe una mesa con ese nombre.',
  cannot_demote_self: 'No puedes quitarte a ti mismo el rol de administrador.',
  invalid_pin: 'El PIN debe tener 4 dígitos.',
  invalid_min_max: 'El mínimo no puede ser mayor que el máximo.',
  invalid_thresholds: 'El umbral de atención debe ser menor que el de tarde.',
  station_required: 'Elige una estación de cocina.',
  validation_error: 'Revisa los campos marcados.'
}
export const adminErrorText = (e: ApiError) => ADMIN_ERRORS[e.code] ?? e.message
