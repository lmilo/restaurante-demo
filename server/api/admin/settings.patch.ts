import { z } from 'zod'
import { getSettings, updateSettings } from '../../domain/admin'
import { assertBrandPatchAllowed } from '../../domain/brandPolicy'
import { DomainError } from '../../domain/errors'
import { isValidTimeZone } from '../../domain/time'
import { assetUrl, fontPairKey, hexColor } from '../../utils/schemas'

const schema = z.object({
  brand: z
    .object({
      name: z.string().trim().min(1).max(80).optional(),
      // Solo el logo que subió el propio bar (se comprueba contra su slug en el handler) o null
      logoUrl: z.string().max(500).nullable().optional(),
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
  const input = await body(event, schema)
  if (raw && typeof raw === 'object' && 'brand' in raw) {
    const { slug, settings } = await getSettings(ctx)
    assertBrandPatchAllowed(raw, { slug, currentLogoUrl: settings.brand.logoUrl })
  }
  return updateSettings(ctx, input)
}, { whileSuspended: true })
