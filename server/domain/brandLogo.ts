import { createHash } from 'node:crypto'
import sharp from 'sharp'
import type { TenantCtx } from '../db/tenant'
import { useFileStorage } from '../utils/storage'
import { getSettings, updateSettings } from './admin'
import { DomainError } from './errors'

/** Tope del archivo original; el endpoint rechaza antes de leer con un poco de margen por el multipart */
export const MAX_LOGO_BYTES = 2 * 1024 * 1024
/** Bomba de descompresión: un PNG diminuto puede declarar miles de millones de píxeles */
const MAX_INPUT_PIXELS = 40_000_000
const LOGO_PX = 512

const UNSUPPORTED = new DomainError(415, 'unsupported_image', 'Sube una imagen PNG, JPG o WebP. No aceptamos SVG ni GIF.')

/** El tipo se decide por los primeros bytes: ni la extensión ni el Content-Type del cliente cuentan */
export function sniffImage(b: Buffer): 'png' | 'jpeg' | 'webp' | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  return null
}

/**
 * Valida y reprocesa el logo: siempre sale un WebP de máx. 512 px, sin metadatos (EXIF/GPS) y
 * re-codificado, así que lo que se sirve nunca es el archivo del cliente.
 */
export async function processLogo(buffer: Buffer): Promise<{ data: Buffer; sha8: string }> {
  if (buffer.length === 0) throw new DomainError(400, 'empty_file', 'El archivo está vacío.')
  if (buffer.length > MAX_LOGO_BYTES) throw new DomainError(413, 'file_too_large', 'El logo pesa más de 2 MB. Sube uno más liviano.')
  if (!sniffImage(buffer)) throw UNSUPPORTED
  let data: Buffer
  try {
    data = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' })
      .rotate()
      .resize({ width: LOGO_PX, height: LOGO_PX, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer()
  } catch {
    // Corrupta, truncada o con demasiados píxeles
    throw new DomainError(415, 'unsupported_image', 'No pudimos leer la imagen. Prueba con otra PNG, JPG o WebP de tamaño normal.')
  }
  return { data, sha8: createHash('sha256').update(data).digest('hex').slice(0, 8) }
}

const TENANT_PREFIX = (tenantId: string) => `tenants/${tenantId}/`
export const logoKey = (tenantId: string, sha8: string) => `${TENANT_PREFIX(tenantId)}logo-${sha8}.webp`
const LOGO_URL = /^\/api\/public\/brand\/[a-z0-9-]+\/logo\?v=([0-9a-f]{8})$/

/**
 * Clave del logo subido de ESTE tenant a partir de `settings.brand.logoUrl`; null si el logo es una URL
 * externa o una ruta del sitio. El prefijo sale siempre de `tenantId`, nunca del texto de la URL.
 */
export function uploadedLogoKey(tenantId: string, logoUrl: string | null | undefined): string | null {
  const v = logoUrl?.match(LOGO_URL)?.[1]
  return v ? logoKey(tenantId, v) : null
}

export async function saveLogo(ctx: TenantCtx, buffer: Buffer) {
  const { data, sha8 } = await processLogo(buffer)
  const store = useFileStorage()
  const current = await getSettings(ctx)
  const previous = uploadedLogoKey(ctx.tenantId, current.settings.brand.logoUrl)
  const key = logoKey(ctx.tenantId, sha8)
  await store.put(key, data, 'image/webp')
  const next = await updateSettings(ctx, { brand: { logoUrl: `/api/public/brand/${current.slug}/logo?v=${sha8}` } })
  // Mismo contenido = misma clave: no borrar lo que acabamos de guardar
  if (previous && previous !== key && previous.startsWith(TENANT_PREFIX(ctx.tenantId))) await store.remove(previous)
  return next
}

export async function removeLogo(ctx: TenantCtx) {
  const current = await getSettings(ctx)
  const previous = uploadedLogoKey(ctx.tenantId, current.settings.brand.logoUrl)
  const next = await updateSettings(ctx, { brand: { logoUrl: null } })
  if (previous) await useFileStorage().remove(previous)
  return next
}

/** Logo servible de un tenant: la clave sale de sus propios ajustes, nunca de la URL pedida */
export async function readLogo(ctx: TenantCtx) {
  const { settings } = await getSettings(ctx)
  const key = uploadedLogoKey(ctx.tenantId, settings.brand.logoUrl)
  return key ? useFileStorage().get(key) : null
}
