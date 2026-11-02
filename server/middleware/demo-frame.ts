import { DEMO_FRAME_HEADER, frameTokenOf, readFrameToken } from '../utils/demoFrame'

/**
 * Modo presentación: convierte el token del marco en la sesión de esta petición
 * (ver server/utils/demoFrame.ts). Inactivo si DEMO_MODE no es true.
 */
export default defineEventHandler((event) => {
  if (!useRuntimeConfig().demoMode) return
  const token = frameTokenOf(event)
  if (!token) return
  const user = readFrameToken(token)
  if (!user) {
    throw createError({ statusCode: 401, statusMessage: 'invalid_demo_frame', message: 'El enlace del modo presentación venció. Recarga /demo.', data: { code: 'invalid_demo_frame' } })
  }
  // Un marco no inicia ni cierra sesión: eso escribiría la cookie que comparte con /demo
  const path = event.path.split('?')[0]
  if (path === '/api/auth/login' || path === '/api/auth/logout') {
    throw createError({ statusCode: 403, statusMessage: 'forbidden', message: 'En el modo presentación la sesión la maneja /demo', data: { code: 'demo_frame_session' } })
  }
  // h3 usa la sesión ya cargada en el contexto antes de leer la cookie (nombre de nuxt-auth-utils)
  event.context.sessions ??= Object.create(null)
  event.context.sessions!['nuxt-session'] = {
    id: `demo-frame:${user.role}`,
    createdAt: Date.now(),
    data: { user, loggedInAt: new Date().toISOString() }
  }
  // Las peticiones internas del SSR ($fetch a /api) copian las cabeceras: así heredan el marco
  event.node.req.headers[DEMO_FRAME_HEADER] = token
})
