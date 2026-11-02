import type { Role } from '../types'

/** A dónde va cada rol después del login (y si entra a una ruta que no le toca) */
export const ROLE_HOME: Record<Role, string> = {
  mesero: '/mesera',
  cocina: '/cocina',
  cajero: '/caja',
  admin: '/dashboard'
}

export const ROLE_LABEL: Record<Role, string> = {
  mesero: 'Mesera',
  // El rol «cocina» es el de las TV de solo lectura: en un bar, la de la barra y la de la cocina
  cocina: 'TV barra y cocina',
  cajero: 'Caja',
  admin: 'Admin'
}

/** Quién entra a cada pantalla. Una sola tabla para que las páginas no lo decidan cada una */
export const PAGE_ROLES = {
  mesera: ['mesero', 'admin'],
  cocina: ['cocina', 'admin'],
  caja: ['cajero', 'admin'],
  dashboard: ['admin'],
  admin: ['admin'],
  demo: ['admin']
} as const satisfies Record<string, readonly Role[]>

export function homeFor(role: Role | null | undefined): string {
  return role ? ROLE_HOME[role] : '/login'
}
