import type { Role } from '~~/shared/types'
import type { MeResponse } from '~~/shared/types/api'

/**
 * Sesión del personal (cookie de nuxt-auth-utils) + ajustes del tenant.
 *
 *   const session = useSession()
 *   session.user.value?.name      // "Camila"
 *   session.role.value            // 'mesero'
 *   await session.loadMe()        // trae settings (umbrales de cocina, propina, zona horaria)
 *   session.settings.value?.kitchenThresholds
 *   await session.logout()
 *
 * Las rutas se protegen con `definePageMeta({ roles: PAGE_ROLES.mesera })` y el middleware
 * global auth: sin sesión → /login?next=…; con otro rol → la pantalla de su rol.
 */
export function useSession() {
  const { loggedIn, user, fetch: refreshSession, clear } = useUserSession()
  const me = useState<MeResponse | null>('session-me', () => null)
  const { api } = useApi()

  const role = computed<Role | null>(() => user.value?.role ?? null)

  async function loadMe() {
    // Sin asignar directo: el tipo de destino haría que TS infiera la ruta al revés (y se ahogue)
    const r = await api('/api/auth/me', { toast: false })
    me.value = r
    return r
  }

  async function login(pin: string, userId?: string, tenant?: string) {
    const r = await api('/api/auth/login', { method: 'POST', body: { pin, userId, tenant }, toast: false })
    await refreshSession()
    me.value = null
    return r.user
  }

  async function logout() {
    try {
      await api('/api/auth/logout', { method: 'POST', toast: false })
    } finally {
      await clear()
      me.value = null
      await navigateTo('/login')
    }
  }

  function hasRole(...roles: readonly Role[]) {
    return role.value !== null && roles.includes(role.value)
  }

  return {
    loggedIn,
    user,
    role,
    me: readonly(me),
    settings: computed(() => me.value?.settings ?? null),
    home: computed(() => homeFor(role.value)),
    loadMe,
    login,
    logout,
    hasRole
  }
}
