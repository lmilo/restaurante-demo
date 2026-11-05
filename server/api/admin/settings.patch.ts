import { z } from 'zod'
import { updateSettings } from '../../domain/admin'
import { DomainError } from '../../domain/errors'
import { isValidTimeZone } from '../../domain/time'
import { assetUrl, fontPairKey, hexColor } from '../../utils/schemas'

const schema = z.object({
  brand: z
    .object({
      name: z.string().trim().min(1).max(80).optional(),
      // Además de URL/ruta del sitio, el logo subido (/api/public/brand/<slug>/logo?v=<sha8>)
      logoUrl: z.union([assetUrl, z.string().regex(/^\/api\/public\/brand\/[a-z0-9-]+\/logo\?v=[0-9a-f]{8}$/)]).nullable().optional(),
      tagline: z.string().trim().max(60).transform((v) => v || null).nullable().optional(),
      colors: z.object({ primary: hexColor, secondary: hexColor, accent: hexColor }).partial().optional(),
      fonts: fontPairKey.optional()
    })
    .optional(),
  tipsEnabled: z.boolean().optional(),
  qrOrderingOnlyOpenTable: z.boolean().optional(),
  kitchenThresholds: z.object({ warnMin: z.number().int().min(1).max(120), lateMin: z.number().int().min(2).max(240) }).partial().optional(),
  // Una zona inválida rompería agotados, dashboard y la emisión fiscal (y con ella el cobro)
  timezone: z.string().min(3).max(60).refine(isValidTimeZone, 'Zona horaria IANA inválida (ej. America/Bogota)').optional(),
  // Llave Bre-B: celular, correo, documento o alfanumérica con @ (la que dé el banco)
  payments: z.object({ brebKey: z.string().trim().min(3).max(60).nullable(), brebQrUrl: assetUrl.nullable() }).partial().optional()
})

// Los módulos (`modules`) son del plan del restaurante: solo el proveedor los cambia con `pnpm tenant:modules`.
// El admin del tenant no puede encenderlos ni apagarlos desde aquí.
export default defineStaffHandler(['admin'], async (event, ctx) => {
  const raw = await readBody(event).catch(() => null)
  if (raw && typeof raw === 'object' && 'modules' in raw) {
    throw new DomainError(403, 'modules_platform_only', 'Los módulos del plan solo los cambia el proveedor.')
  }
  return updateSettings(ctx, await body(event, schema))
})
