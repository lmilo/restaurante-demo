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
}

export {}
