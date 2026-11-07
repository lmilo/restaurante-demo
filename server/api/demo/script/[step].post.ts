import { asc, eq } from 'drizzle-orm'
import { users } from '../../../db/schema'
import { withTenant } from '../../../db/tenant'
import { runScriptStep, SCRIPT_STEPS } from '../../../domain/demoScript'
import { ensureQrActor } from '../../../domain/qrOrders'

/**
 * Ejecuta un paso del guion de /demo como lo haría la persona de ese rol
 * (docs/API.md §11). Solo admin, solo con NUXT_DEMO_MODE=true y solo en el tenant de demo.
 */
export default defineEventHandler(async (event) => {
  assertDemoMode(event)
  const auth = await requireAuth(event, ['admin'])
  assertDemoTenant(auth)
  const step = SCRIPT_STEPS.find((s) => s.key === getRouterParam(event, 'step'))
  if (!step) throw createError({ statusCode: 404, statusMessage: 'not_found', message: 'Paso desconocido', data: { code: 'not_found' } })
  try {
    // El evento sale firmado por quien lo haría de verdad: la cocina ve «Camila», la caja a su cajero
    const actorId = step.actor
      ? await withTenant(auth.tenantId, async (ctx) => {
          // El pedido por QR lo firma el usuario sistema «Cliente (QR)», como el de la carta
          if (step.actor === 'qr') return ensureQrActor(ctx)
          const { tx } = ctx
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
