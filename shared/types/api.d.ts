/**
 * Respuestas de la API, derivadas de los handlers de server/api (no se escriben a mano).
 * Nitro genera InternalApi en .nuxt/types/nitro-routes.d.ts con lo que devuelve cada handler,
 * ya serializado (Date → string). Si el backend cambia, estos tipos cambian solos.
 *
 * Es .d.ts a propósito: InternalApi solo existe en el contexto de app/ y server/, no en el de
 * shared/ (tsconfig.shared no ve las rutas de Nitro). Como declaración, el contexto shared no la
 * revisa (skipLibCheck) y en app/ resuelve completa. Impórtala desde app/: `~~/shared/types/api`.
 */
import type {
  ExtractedRouteMethod,
  InternalApi,
  NitroFetchOptions,
  NitroFetchRequest,
  TypedInternalResponse
} from 'nitropack/types'

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete'

/** Respuesta de `METHOD ruta` tal como la define el handler. Ej.: ApiResponse<'/api/orders/:id'> */
export type ApiResponse<R extends keyof InternalApi, M extends Method = 'get'> = M extends keyof InternalApi[R]
  ? InternalApi[R][M]
  : never

type Item<T> = T extends readonly (infer U)[] ? U : never

// ── Sesión ───────────────────────────────────────────────────────────
export type MeResponse = ApiResponse<'/api/auth/me'>
export type SessionUser = MeResponse['user']
export type StaffListResponse = ApiResponse<'/api/auth/staff'>
export type StaffMember = Item<StaffListResponse['users']>
export type PublicBrandResponse = ApiResponse<'/api/public/brand'>

// ── Carta ────────────────────────────────────────────────────────────
export type MenuResponse = ApiResponse<'/api/menu'>
export type MenuCategory = Item<MenuResponse['categories']>
export type MenuProduct = Item<MenuCategory['products']>
export type MenuModifierGroup = Item<MenuProduct['modifierGroups']>
export type MenuModifier = Item<MenuModifierGroup['modifiers']>
export type PublicMenuResponse = ApiResponse<'/api/public/menu/:qrToken'>
export type PublicSlugMenuResponse = ApiResponse<'/api/public/menu/by-slug/:slug'>
export type PublicMenuProduct = Item<Item<PublicMenuResponse['categories']>['products']>
export type QrOrderResponse = ApiResponse<'/api/public/orders/:qrToken', 'post'>
export type AvailabilityResult = ApiResponse<'/api/products/:id/sold-out', 'post'>

// ── Mesas y órdenes ──────────────────────────────────────────────────
export type TablesResponse = ApiResponse<'/api/tables'>
export type TableView = Item<TablesResponse['tables']>
export type OrderView = ApiResponse<'/api/orders/:id'>
export type OrderItemView = Item<OrderView['items']>
export type OpenOrderSummary = Item<ApiResponse<'/api/orders'>>
export type SendResult = ApiResponse<'/api/orders/:id/send', 'post'>
export type BillResponse = ApiResponse<'/api/orders/:id/bill'>
export type PendingPickupsResponse = ApiResponse<'/api/pickups/pending'>

// ── Cocina ───────────────────────────────────────────────────────────
export type KitchenTicketsResponse = ApiResponse<'/api/kitchen/tickets'>
export type KitchenTicket = Item<KitchenTicketsResponse['tickets']>
export type KitchenTicketItem = Item<KitchenTicket['items']>
export type AllDayResponse = ApiResponse<'/api/kitchen/all-day'>
export type KitchenStation = Item<ApiResponse<'/api/kitchen/stations'>>
/** Antigüedad del ticket: ok (a tiempo), warn (atención), late (tarde) */
export type Urgency = KitchenTicket['urgency']

// ── Caja y documento POS ─────────────────────────────────────────────
export type CashSessionResponse = ApiResponse<'/api/cashier/session'>
export type ChargeResult = ApiResponse<'/api/cashier/orders/:id/charges', 'post'>
export type FiscalDocument = ApiResponse<'/api/fiscal/documents/:id'>

// ── Dashboard y admin ────────────────────────────────────────────────
export type DashboardToday = ApiResponse<'/api/dashboard/today'>
export type DashboardCompare = ApiResponse<'/api/dashboard/compare'>
export type AdminSettings = ApiResponse<'/api/admin/settings'>

/** Forma de error de la API (docs/API.md §0). Decide por `code`, nunca por el texto */
export interface ApiErrorBody {
  statusCode: number
  statusMessage?: string
  message?: string
  data?: { code?: string; [k: string]: unknown }
}

/** Opciones propias de useApi además de las de $fetch */
export interface ApiExtras {
  /** Cabecera Idempotency-Key (envío a cocina, cobros). Ver useIdempotencyKey */
  idempotencyKey?: string
  /** false: no mostrar toast; string: texto propio para el toast de error */
  toast?: boolean | string
}

/** Firma de `api()` de useApi: igual a $fetch de Nuxt (respuesta inferida por ruta y método) */
export type ApiFetch = <
  T = unknown,
  R extends NitroFetchRequest = NitroFetchRequest,
  O extends NitroFetchOptions<R> = NitroFetchOptions<R>
>(
  url: R,
  opts?: O & ApiExtras
) => Promise<TypedInternalResponse<R, T, NitroFetchOptions<R> extends O ? 'get' : ExtractedRouteMethod<R, O>>>

// ── Panel del proveedor (/plataforma) ────────────────────────────────
export type PlatformMe = ApiResponse<'/api/platform/auth/me'>
export type PlatformTenants = ApiResponse<'/api/platform/tenants'>
export type PlatformTenant = Item<PlatformTenants>
export type PlatformTenantDetail = ApiResponse<'/api/platform/tenants/:slug'>
export type PlatformUsage = ApiResponse<'/api/platform/tenants/:slug/usage'>
export type PlatformWeek = Item<PlatformUsage['weeks']>
export type PlatformPrices = ApiResponse<'/api/platform/prices'>
export type PlatformCharges = ApiResponse<'/api/platform/charges'>
export type PlatformCharge = Item<PlatformCharges['charges']>
export type PlatformDevice = Item<ApiResponse<'/api/platform/devices'>>
export type PlatformTenantDevice = Item<ApiResponse<'/api/platform/tenants/:slug/devices'>>
export type PlatformTenantUser = Item<ApiResponse<'/api/platform/tenants/:slug/users'>>
export type PlatformCreated = ApiResponse<'/api/platform/tenants', 'post'>
