import type { PlatformMe } from '~~/shared/types/api'

/**
 * Guard del panel del proveedor: `definePageMeta({ middleware: 'platform' })` en cada página de
 * /plataforma salvo /plataforma/entrar. Pide `me` al servidor (con la cookie de plataforma, que es
 * distinta de la del bar) y solo deja pasar una sesión con segundo factor completo.
 * Es un middleware con nombre, no global: auth.global.ts (bar) no se toca.
 */
export default defineNuxtRouteMiddleware(async () => {
  const me = usePlatformMe()
  if (me.value?.mfa) return
  try {
    const r = (await useRequestFetch()('/api/platform/auth/me')) as PlatformMe
    if (r.mfa) {
      me.value = r
      return
    }
  } catch {
    // 401: sin sesión o vencida
  }
  me.value = null
  return navigateTo(PLATFORM_LOGIN)
})
