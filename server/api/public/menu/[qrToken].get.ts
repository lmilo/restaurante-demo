import { eq } from 'drizzle-orm'
import { diningTables } from '../../../db/schema'
import { withTenant } from '../../../db/tenant'
import { resolveQr } from '../../../domain/auth'
import { assertWritable } from '../../../domain/accountStatus'
import { UNAVAILABLE_MENU_MESSAGE } from '../../../domain/publicMenu'
import { getMenu, loadSettings, publicLegal } from '../../../domain/menu'

/** Carta pública del QR: solo lectura, sin datos personales ni precios de costo */
export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'qrToken') ?? ''
  const qr = /^[\w-]{10,64}$/.test(token) ? await resolveQr(token) : null
  if (!qr) throw createError({ statusCode: 404, statusMessage: 'not_found', message: 'Mesa no encontrada', data: { code: 'not_found' } })
  try {
    return await withTenant(qr.tenantId, async (ctx) => {
      await assertWritable(ctx, { message: UNAVAILABLE_MENU_MESSAGE })
      const [table] = await ctx.tx.select().from(diningTables).where(eq(diningTables.id, qr.tableId))
      const menu = await getMenu(ctx, { publicView: true })
      // Solo se expone si el cliente puede pedir (no el resto de los ajustes ni el modo «solo mesa abierta»)
      const ordering = (await loadSettings(ctx)).modules.qrOrdering
      return {
        table: { label: table!.label },
        ordering,
        ...menu,
        legal: publicLegal(menu.tenant.tipsEnabled, !!useRuntimeConfig(event).demoMode)
      }
    })
  } catch (err) {
    throw toHttpError(err)
  }
})
