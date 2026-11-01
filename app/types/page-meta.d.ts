import type { Role } from '~~/shared/types'

declare module '#app' {
  interface PageMeta {
    /** Roles que pueden abrir la página (ver PAGE_ROLES). Sin esto, la ruta es pública */
    roles?: readonly Role[]
    /** Título de la barra del layout staff y de la pestaña */
    title?: string
  }
}

export {}
