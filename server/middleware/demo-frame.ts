import { DEMO_FRAME_HEADER, frameTokenOf, readFrameToken } from '../utils/demoFrame'

const invalid = () =>
  createError({ statusCode: 401, statusMessage: 'invalid_demo_frame', message: 'El enlace del modo presentación venció. Recarga /demo.', data: { code: 'invalid_demo_frame' } })

/**
 * Modo presentación: convierte el token del marco en la sesión de esta petición
 * (ver server/utils/demoFrame.ts). Inactivo si NUXT_DEMO_MODE no es true en runtime.
 * La vigencia contra la base (usuario activo, versión de sesión, época de demo) la
 * comprueba cada handler autenticado (server/utils/api.ts).
 */
export default defineEventHandler((event) => {
  if (!useRuntimeConfig(event).demoMode) return
  const found = frameTokenOf(event)
  if (!found) return
  // En la URL el token queda en historial y logs: solo vale para leer (documento del iframe y SSE)
  if (found.fromQuery && event.method !== 'GET' && event.method !== 'HEAD') {
    throw createError({ statusCode: 401, statusMessage: 'invalid_demo_frame', message: 'El token del marco va en la cabecera x-demo-frame', data: { code: 'demo_frame_header_required' } })
  }
  const user = readFrameToken(found.token)
  if (!user) throw invalid()
  // Un marco no inicia ni cierra sesión ni autoriza aparatos: eso escribiría las cookies que comparte con /demo.
  // Tampoco necesita la cookie `device`: el token lo emitió un admin desde un aparato autorizado
  const path = event.path.split('?')[0]
  if (path === '/api/auth/login' || path === '/api/auth/logout' || path === '/api/auth/device') {
    throw createError({ statusCode: 403, statusMessage: 'forbidden', message: 'En el modo presentación la sesión la maneja /demo', data: { code: 'demo_frame_session' } })
  }
  const { sessionVersion, demoEpoch, ...sessionUser } = user
  // h3 usa la sesión ya cargada en el contexto antes de leer la cookie (nombre de nuxt-auth-utils)
  event.context.sessions ??= Object.create(null)
  event.context.sessions!['nuxt-session'] = {
    id: `demo-frame:${user.role}`,
    createdAt: Date.now(),
    data: { user: sessionUser, loggedInAt: new Date().toISOString(), secure: { v: sessionVersion, demoEpoch } }
  }
  // Las peticiones internas del SSR ($fetch a /api) copian las cabeceras: así heredan el marco
  event.node.req.headers[DEMO_FRAME_HEADER] = found.token
  // El documento con el token en la URL no debe filtrarse por Referer ni quedar en caché compartida
  setResponseHeader(event, 'Referrer-Policy', 'no-referrer')
  setResponseHeader(event, 'Cache-Control', 'no-store')
})
