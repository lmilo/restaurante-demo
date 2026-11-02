import { seedDemo } from '../../db/seed'
import { withTenant } from '../../db/tenant'
import { buildDemoFrames } from '../../utils/demoFrame'

/**
 * Restaura la semilla del tenant de demo. Solo admin y solo con NUXT_DEMO_MODE=true.
 * Revoca los tokens de marco anteriores y devuelve los nuevos en `frames`.
 */
export default defineEventHandler(async (event) => {
  assertDemoMode(event)
  const auth = await requireAuth(event, ['admin'])
  assertDemoTenant(auth)
  try {
    const started = Date.now()
    const result = await seedDemo({ actorId: auth.userId })
    const ms = Date.now() - started
    const frames = await withTenant(auth.tenantId, (ctx) => buildDemoFrames(ctx, auth))
    return { ok: true, ...result, ms, ...frames }
  } catch (err) {
    throw toHttpError(err)
  }
})
