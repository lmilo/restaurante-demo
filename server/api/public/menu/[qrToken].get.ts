import { eq } from 'drizzle-orm'
import { diningTables } from '../../../db/schema'
import { withTenant } from '../../../db/tenant'
import { resolveQr } from '../../../domain/auth'
import { getMenu } from '../../../domain/menu'

/** Carta pública del QR: solo lectura, sin datos personales ni precios de costo */
export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'qrToken') ?? ''
  const qr = /^[\w-]{10,64}$/.test(token) ? await resolveQr(token) : null
  if (!qr) throw createError({ statusCode: 404, statusMessage: 'not_found', message: 'Mesa no encontrada', data: { code: 'not_found' } })
  return withTenant(qr.tenantId, async (ctx) => {
    const [table] = await ctx.tx.select().from(diningTables).where(eq(diningTables.id, qr.tableId))
    const menu = await getMenu(ctx, { publicView: true })
    return {
      table: { label: table!.label },
      ...menu,
      legal: {
        tips: menu.tenant.tipsEnabled
          ? 'La propina es voluntaria y se entrega a quienes te atienden. Puedes aceptarla, modificarla o rechazarla. Para quejas: Superintendencia de Industria y Comercio.'
          : null,
        prices: 'Precios en pesos colombianos con impuesto al consumo (INC 8 %) incluido.',
        // Ley 124 de 1994: va donde se ofrezcan bebidas embriagantes
        alcohol: 'Prohíbese el expendio de bebidas embriagantes a menores de edad. El exceso de alcohol es perjudicial para la salud.',
        // En la demo comercial los precios no son del local: son sugeridos de mercado
        samplePrices: useRuntimeConfig(event).demoMode ? 'Precios de ejemplo para esta demostración: la carta real la confirma el local.' : null
      }
    }
  })
})
