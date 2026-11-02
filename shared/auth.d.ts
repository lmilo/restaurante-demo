declare module '#auth-utils' {
  interface User {
    id: string
    tenantId: string
    name: string
    role: 'admin' | 'cajero' | 'mesero' | 'cocina'
  }

  interface UserSession {
    user: User
    loggedInAt: string
  }

  /** Solo servidor: nuxt-auth-utils no lo envía al cliente */
  interface SecureSessionData {
    /** users.session_version al iniciar sesión: si cambió, la sesión quedó revocada */
    v?: number
    /** Época de demo del token de marco: el reinicio de la demo la sube y revoca el token */
    demoEpoch?: number
    /** devices.id del aparato autorizado donde se inició la sesión */
    d?: string
    /** Id de esta sesión: vale mientras sea devices.session_id (el logout lo borra) */
    sid?: string
  }
}

export {}
