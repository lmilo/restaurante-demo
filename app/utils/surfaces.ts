import type { Role } from '~~/shared/types'

/** Pantallas entre las que salta el personal desde la barra. Quién entra lo decide PAGE_ROLES */
export const SURFACES = [
  { to: '/dashboard', label: 'Hoy', icon: 'chart-column', roles: PAGE_ROLES.dashboard },
  { to: '/caja', label: 'Caja', icon: 'hand-coins', roles: PAGE_ROLES.caja },
  { to: '/mesera', label: 'Mesera', icon: 'notebook-pen', roles: PAGE_ROLES.mesera },
  { to: '/cocina', label: 'Cocina', icon: 'chef-hat', roles: PAGE_ROLES.cocina },
  { to: '/admin', label: 'Admin', icon: 'settings', roles: PAGE_ROLES.admin },
  { to: '/demo', label: 'Demo', icon: 'presentation', roles: PAGE_ROLES.demo }
] as const

export function surfacesFor(role: Role | null | undefined) {
  return role ? SURFACES.filter((s) => (s.roles as readonly Role[]).includes(role)) : []
}
