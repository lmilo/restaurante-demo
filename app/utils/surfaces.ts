import type { ModuleKey, Role, TenantModules } from '~~/shared/types'
import { PAGE_ROLES } from '../../shared/utils/roles'

/** Pantallas entre las que salta el personal desde la barra. Quién entra lo decide PAGE_ROLES */
interface Surface {
  to: string
  label: string
  icon: string
  roles: readonly Role[]
  /** Módulo del tenant del que depende; apagado, la pantalla sale de la barra */
  module?: ModuleKey
  /** Solo el tenant de demo (Comal Azul) la ve; mientras `isDemo` no se sepa, queda fuera */
  demoOnly?: boolean
}

export const SURFACES: readonly Surface[] = [
  { to: '/dashboard', label: 'Hoy', icon: 'chart-column', roles: PAGE_ROLES.dashboard },
  { to: '/caja', label: 'Caja', icon: 'hand-coins', roles: PAGE_ROLES.caja, module: 'cashier' },
  { to: '/mesera', label: 'Mesera', icon: 'notebook-pen', roles: PAGE_ROLES.mesera },
  { to: '/cocina', label: 'TV', icon: 'tv', roles: PAGE_ROLES.cocina },
  { to: '/admin', label: 'Admin', icon: 'settings', roles: PAGE_ROLES.admin },
  { to: '/demo', label: 'Demo', icon: 'presentation', roles: PAGE_ROLES.demo, demoOnly: true }
]

/** Sin `modules` (settings aún sin cargar) se muestran todas: nadie pierde la barra mientras llega /api/auth/me */
export function surfacesFor(role: Role | null | undefined, modules?: Partial<TenantModules> | null, isDemo?: boolean) {
  return role
    ? SURFACES.filter((s) => s.roles.includes(role) && !(s.module && modules && modules[s.module] === false) && !(s.demoOnly && isDemo !== true))
    : []
}
