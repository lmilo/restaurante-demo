import type { Role } from '~~/shared/types'

/**
 * Guard por rol. Una página declara quién entra con `definePageMeta({ roles: PAGE_ROLES.caja })`
 * (tabla única en shared/utils/roles.ts). Sin `roles` la ruta es pública (login, carta QR).
 */
export default defineNuxtRouteMiddleware((to) => {
  const roles = to.meta.roles as readonly Role[] | undefined
  if (!roles) return
  const { loggedIn, user } = useUserSession()
  if (!loggedIn.value || !user.value) {
    return navigateTo({ path: '/login', query: to.fullPath !== '/' ? { next: to.fullPath } : undefined })
  }
  if (!roles.includes(user.value.role)) return navigateTo(homeFor(user.value.role))
})
