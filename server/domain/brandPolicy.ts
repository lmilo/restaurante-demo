import { badRequest, DomainError } from './errors'

const OWN_LOGO = /^\/api\/public\/brand\/([a-z0-9-]+)\/logo\?v=[0-9a-f]{8}$/

/** `true` solo para el logo subido por ESTE bar (`/api/public/brand/<su slug>/logo?v=<sha8>`); nunca el de otro ni una URL escrita a mano */
export function ownLogoUrl(url: string, ownSlug: string): boolean {
  const m = OWN_LOGO.exec(url)
  return !!m && m[1] === ownSlug
}

/**
 * Reglas de marca que el admin de un bar no puede saltarse en el PATCH de ajustes.
 * - `brand.kit` (kit de Comal Azul) lo ponen la semilla y las migraciones: 403.
 * - `logoUrl` solo acepta el logo propio subido desde Marca (o reenviar el valor que ya tiene, o null): 400.
 */
export function assertBrandPatchAllowed(raw: unknown, own: { slug: string; currentLogoUrl: string | null }) {
  const brand = raw && typeof raw === 'object' ? (raw as { brand?: unknown }).brand : undefined
  if (!brand || typeof brand !== 'object') return
  if ('kit' in brand) throw new DomainError(403, 'brand_kit_platform_only', 'El kit de marca no se puede cambiar desde Ajustes.')
  const logoUrl = (brand as { logoUrl?: unknown }).logoUrl
  if (typeof logoUrl === 'string' && logoUrl && logoUrl !== own.currentLogoUrl && !ownLogoUrl(logoUrl, own.slug)) {
    throw badRequest('invalid_logo_url', 'El logo debe subirse desde Marca: no se acepta una dirección escrita a mano.')
  }
}
