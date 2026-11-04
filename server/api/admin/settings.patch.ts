import { z } from 'zod'
import { updateSettings } from '../../domain/admin'
import { isValidTimeZone } from '../../domain/time'
import { assetUrl, hexColor } from '../../utils/schemas'

const schema = z.object({
  brand: z
    .object({
      name: z.string().trim().min(1).max(80).optional(),
      logoUrl: assetUrl.nullable().optional(),
      tagline: z.string().trim().max(60).transform((v) => v || null).nullable().optional(),
      colors: z.object({ primary: hexColor, secondary: hexColor, accent: hexColor }).partial().optional()
    })
    .optional(),
  tipsEnabled: z.boolean().optional(),
  modules: z.object({ cashier: z.boolean(), qrOrdering: z.boolean(), publicMenu: z.boolean() }).partial().optional(),
  qrOrderingOnlyOpenTable: z.boolean().optional(),
  kitchenThresholds: z.object({ warnMin: z.number().int().min(1).max(120), lateMin: z.number().int().min(2).max(240) }).partial().optional(),
  // Una zona inválida rompería agotados, dashboard y la emisión fiscal (y con ella el cobro)
  timezone: z.string().min(3).max(60).refine(isValidTimeZone, 'Zona horaria IANA inválida (ej. America/Bogota)').optional(),
  // Llave Bre-B: celular, correo, documento o alfanumérica con @ (la que dé el banco)
  payments: z.object({ brebKey: z.string().trim().min(3).max(60).nullable(), brebQrUrl: assetUrl.nullable() }).partial().optional()
})

export default defineStaffHandler(['admin'], async (event, ctx) => updateSettings(ctx, await body(event, schema)))
