import type { ModuleKey, Role } from '~~/shared/types'

/**
 * Guard por rol. Una página declara quién entra con `definePageMeta({ roles: PAGE_ROLES.caja })`
 * (tabla única en shared/utils/roles.ts). Sin `roles` la ruta es pública (login, carta QR).
 */
export default defineNuxtRouteMiddleware(async (to) => {
  const roles = to.meta.roles as readonly Role[] | undefined
  if (!roles) return
  const { loggedIn, user } = useUserSession()
  if (!loggedIn.value || !user.value) {
    return navigateTo({ path: '/login', query: to.fullPath !== '/' ? { next: to.fullPath } : undefined })
  }
  if (!roles.includes(user.value.role)) return navigateTo(homeFor(user.value.role))
  if (to.meta.demoOnly) {
    const session = useSession()
    const me = session.me.value ?? (await session.loadMe().catch(() => null))
    if (!me?.isDemo) return navigateTo(homeFor(user.value.role))
  }
  // `meta.module`: la página depende de un módulo del tenant; apagado, vuelve a la pantalla del rol
  const module = to.meta.module as ModuleKey | undefined
  if (module) {
    const session = useSession()
    const me = session.me.value ?? (await session.loadMe().catch(() => null))
    // Si el hogar del rol es la propia página apagada (cajero), no se redirige: evita un bucle
    const home = homeFor(user.value.role)
    if (me && me.settings.modules[module] === false && home !== to.path) return navigateTo(home)
  }
})
