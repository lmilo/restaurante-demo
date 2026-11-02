import { asc, eq } from 'drizzle-orm'
import { DEMO_TENANT_ID } from '../../../db/seed'
import { users } from '../../../db/schema'
import { withTenant } from '../../../db/tenant'
import { runScriptStep, SCRIPT_STEPS } from '../../../domain/demoScript'

/**
 * Ejecuta un paso del guion de /demo como lo haría la persona de ese rol
 * (docs/API.md §11). Solo admin, solo con DEMO_MODE=true y solo en el tenant de demo.
 */
export default defineEventHandler(async (event) => {
  if (!useRuntimeConfig().demoMode) {
    throw createError({ statusCode: 404, statusMessage: 'not_found', message: 'No disponible', data: { code: 'demo_disabled' } })
  }
  const auth = await requireAuth(event, ['admin'])
  if (auth.tenantId !== DEMO_TENANT_ID) {
    throw createError({ statusCode: 403, statusMessage: 'forbidden', message: 'El guion solo corre en el tenant de demo', data: { code: 'forbidden' } })
  }
  const step = SCRIPT_STEPS.find((s) => s.key === getRouterParam(event, 'step'))
  if (!step) throw createError({ statusCode: 404, statusMessage: 'not_found', message: 'Paso desconocido', data: { code: 'not_found' } })
  try {
    // El evento sale firmado por quien lo haría de verdad: la cocina ve «Camila», la caja a su cajero
    const actorId = step.actor
      ? await withTenant(auth.tenantId, async ({ tx }) => {
          const [u] = await tx.select().from(users).where(eq(users.role, step.actor!)).orderBy(asc(users.name)).limit(1)
          return u?.id ?? auth.userId
        })
      : auth.userId
    const result = await withTenant(auth.tenantId, (ctx) => runScriptStep(ctx, step.key), { actorId })
    return { step: step.key, ...result }
  } catch (err) {
    throw toHttpError(err)
  }
})
