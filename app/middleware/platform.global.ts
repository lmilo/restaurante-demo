import type { PlatformMe } from '~~/shared/types/api'

/**
 * Guard global del panel del proveedor: cubre TODO /plataforma/** salvo /plataforma/entrar, así una página
 * nueva nace protegida (fail-closed). Pide `me` al servidor (cookie de plataforma, distinta de la del bar)
 * y solo deja pasar una sesión con segundo factor completo. La API se protege aparte (server/utils/platformApi.ts).
 */
export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path !== '/plataforma' && !to.path.startsWith('/plataforma/')) return
  if (to.path === PLATFORM_LOGIN || to.path === `${PLATFORM_LOGIN}/`) return
  const me = usePlatformMe()
  if (me.value?.mfa) return
  try {
    const r = (await useRequestFetch()('/api/platform/auth/me')) as PlatformMe
    if (r.mfa) {
      me.value = r
      return
    }
  } catch (err) {
    // 401: sin sesión o vencida. Cualquier otro fallo también cierra (fail-closed), pero se deja rastro
    // para no confundir una caída del servidor con «sin sesión»
    const status = (err as { statusCode?: number; status?: number }).statusCode ?? (err as { status?: number }).status
    if (status !== 401) console.warn('[plataforma] no se pudo verificar la sesión', { status: status ?? 'sin respuesta' })
  }
  me.value = null
  return navigateTo(PLATFORM_LOGIN)
})
