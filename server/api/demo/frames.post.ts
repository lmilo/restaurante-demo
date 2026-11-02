import { withTenant } from '../../db/tenant'
import { buildDemoFrames } from '../../utils/demoFrame'

/**
 * Tokens de sesión por marco para /demo (docs/API.md §11). Solo admin del tenant
 * de demo y solo con NUXT_DEMO_MODE=true. Vencen en 2 h y el reinicio los revoca.
 */
export default defineEventHandler(async (event) => {
  assertDemoMode(event)
  const auth = await requireAuth(event, ['admin'])
  assertDemoTenant(auth)
  try {
    return await withTenant(auth.tenantId, (ctx) => buildDemoFrames(ctx, auth))
  } catch (err) {
    throw toHttpError(err)
  }
})
