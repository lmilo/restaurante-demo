import type { PlatformMe } from '~~/shared/types/api'

/**
 * Sesión y fetch del panel del proveedor (/plataforma). Es independiente de useApi/useSession (esos son
 * del bar): sin toasts del bar, y un 401 lleva a /plataforma/entrar, nunca a /login.
 *
 *   const { api, toApiError } = usePlatformApi()
 *   const bares = await api('/api/platform/tenants')
 */
/**
 * Fetch del panel. La inferencia por ruta de Nitro no distingue `/tenants/${slug}` de `/tenants/slug-available`,
 * así que la respuesta se tipa en cada llamada con los tipos de shared/types/api (`api<PlatformTenant[]>(…)`).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PlatformFetch = <T = any>(url: string, opts?: Record<string, any>) => Promise<T>

export const PLATFORM_LOGIN = '/plataforma/entrar'

/** Quién está dentro (null = sin sesión completa). Lo llena el middleware `platform` o la página de entrada */
export function usePlatformMe() {
  return useState<PlatformMe | null>('platform-me', () => null)
}

export function usePlatformApi() {
  const fetcher = useRequestFetch()
  const me = usePlatformMe()
  const raw = fetcher as unknown as (url: string, opts: Record<string, unknown>) => Promise<unknown>

  const api = (async (url: string, opts?: Record<string, unknown>) => {
    try {
      return await raw(url, opts ?? {})
    } catch (e) {
      const err = toApiError(e)
      if (err.status === 401 && import.meta.client && useRoute().path !== PLATFORM_LOGIN) {
        me.value = null
        await navigateTo(PLATFORM_LOGIN)
      }
      throw err
    }
  }) as unknown as PlatformFetch

  return { api, toApiError, me }
}

/** Texto para una persona a partir del error (la API ya responde en español; cubre red y 429) */
export function platformErrorText(e: unknown): string {
  const err = toApiError(e)
  if (err.offline) return 'No hay conexión con el servidor. Revisa el internet y vuelve a intentar.'
  if (err.status === 429 && err.code === 'too_many_attempts') return 'Demasiados intentos desde esta red. Espera unos minutos y vuelve a intentar.'
  return err.message
}
