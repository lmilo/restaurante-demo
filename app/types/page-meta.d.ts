import type { Role } from '~~/shared/types'

declare module '#app' {
  interface PageMeta {
    /** Roles que pueden abrir la página (ver PAGE_ROLES). Sin esto, la ruta es pública */
    roles?: readonly Role[]
    /** Solo el tenant de demo la abre; el resto vuelve a la pantalla de su rol */
    demoOnly?: boolean
    /** Título de la barra del layout staff y de la pestaña */
    title?: string
  }
}

export {}
