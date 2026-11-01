import { DEMO_TENANT_ID, seedDemo } from '../../db/seed'

/** Restaura la semilla del tenant de demo. Solo admin y solo con DEMO_MODE=true */
export default defineEventHandler(async (event) => {
  if (!useRuntimeConfig().demoMode) {
    throw createError({ statusCode: 404, statusMessage: 'not_found', message: 'No disponible', data: { code: 'demo_disabled' } })
  }
  const auth = await requireAuth(event, ['admin'])
  if (auth.tenantId !== DEMO_TENANT_ID) {
    throw createError({ statusCode: 403, statusMessage: 'forbidden', message: 'Solo el tenant de demo se reinicia', data: { code: 'forbidden' } })
  }
  try {
    const started = Date.now()
    const result = await seedDemo({ actorId: auth.userId })
    return { ok: true, ...result, ms: Date.now() - started }
  } catch (err) {
    throw toHttpError(err)
  }
})
