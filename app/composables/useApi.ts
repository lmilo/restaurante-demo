import type { ApiErrorBody, ApiExtras, ApiFetch } from '~~/shared/types/api'

/**
 * Fetch tipado contra la API propia, con errores normalizados y toast automático.
 *
 * El tipo de respuesta sale solo del handler de server/api (InternalApi de Nitro):
 *
 *   const { api } = useApi()
 *   const order = await api(`/api/orders/${id}`)                       // OrderView
 *   const r = await api(`/api/orders/${id}/send`, {
 *     method: 'POST', body: { items }, idempotencyKey: key.value      // SendResult
 *   })
 *
 * Si falla lanza ApiError ({ status, code, message, data }) y, salvo `toast: false`,
 * muestra un toast con el texto del servidor (o el de ERROR_COPY por código).
 * 401 lleva al login. Decide por `err.code`, nunca por el texto.
 */

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public data: Record<string, unknown> = {}
  ) {
    super(message)
    this.name = 'ApiError'
  }

  /** Error de red: no hubo respuesta del servidor */
  get offline() {
    return this.status === 0
  }
}

/** Textos por código cuando el del servidor no sirve tal cual para la persona (BRAND.md §Errores) */
export const ERROR_COPY: Record<string, string> = {
  network: 'Sin conexión. Revisa el internet e inténtalo otra vez.',
  unauthenticated: 'Tu sesión terminó. Vuelve a entrar con tu PIN.',
  session_revoked: 'Tu sesión se cerró porque cambiaron tu usuario. Vuelve a entrar con tu PIN.',
  forbidden: 'Tu usuario no tiene permiso para esto.',
  invalid_pin: 'Ese PIN no es.',
  too_many_attempts: 'Demasiados intentos. Espera un minuto.',
  order_not_open: 'Esta cuenta ya está cerrada.',
  no_open_session: 'No hay un turno de caja abierto. Ábrelo para cobrar.',
  internal: 'Algo falló en el servidor. Inténtalo otra vez.'
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err
  const e = err as { statusCode?: number; status?: number; data?: ApiErrorBody; message?: string; response?: unknown }
  const status = e?.statusCode ?? e?.status ?? e?.data?.statusCode ?? 0
  if (!status) return new ApiError(0, 'network', ERROR_COPY.network!)
  const body = e.data
  const code = body?.data?.code ?? body?.statusMessage ?? (status >= 500 ? 'internal' : 'error')
  const message = (status >= 500 ? ERROR_COPY.internal : undefined) ?? body?.message ?? ERROR_COPY[code] ?? 'No se pudo completar.'
  return new ApiError(status, code, message, (body?.data as Record<string, unknown>) ?? {})
}

export function useApi() {
  // En SSR reenvía la cookie de sesión; en el cliente es $fetch normal
  const fetcher = useRequestFetch()
  const toast = useToast()

  const rawFetch = fetcher as unknown as (url: string, opts: Record<string, unknown>) => Promise<unknown>

  const api = (async (url: string, opts?: Record<string, unknown> & ApiExtras & { headers?: HeadersInit }) => {
    const { idempotencyKey, toast: toastOpt = true, headers, ...rest } = opts ?? {}
    const finalHeaders = new Headers(headers)
    if (idempotencyKey) finalHeaders.set('Idempotency-Key', idempotencyKey)
    try {
      return await rawFetch(url, { ...rest, headers: finalHeaders })
    } catch (raw) {
      const err = toApiError(raw)
      if (import.meta.client) {
        if (err.status === 401 && useDemoFrame().value) {
          // Dentro de /demo: el token del marco venció o se revocó; /demo pide uno nuevo y recarga el marco
        } else if (err.status === 401 && useRoute().path !== '/login') {
          // `session_revoked` (desactivado, otro rol o PIN nuevo) o sesión vencida: el servidor ya borró la cookie
          const from = useRoute().fullPath
          await useUserSession().fetch().catch(() => {})
          // Otra petición o el middleware pudo llevarlo ya al login mientras se esperaba: no anidar `next`
          if (useRoute().path !== '/login') await navigateTo({ path: '/login', query: { next: from } })
        } else if (toastOpt !== false) {
          toast.show({
            title: typeof toastOpt === 'string' ? toastOpt : err.message,
            variant: err.offline ? 'warning' : 'danger',
            icon: err.offline ? 'wifi-off' : undefined
          })
        }
      }
      throw err
    }
  }) as ApiFetch

  return { api, toApiError }
}
