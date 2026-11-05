import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readLogo, removeLogo, saveLogo, processLogo, uploadedLogoKey, logoKey, MAX_LOGO_BYTES } from '../server/domain/brandLogo'
import { getSettings } from '../server/domain/admin'
import { LocalStorage, setFileStorage } from '../server/utils/storage'
import { createTenant, type TestTenant } from './helpers'

/**
 * Almacenamiento: disco en el directorio temporal del sistema (una carpeta por corrida; los tests no borran
 * archivos y así no se acumulan en el repo). Producción usa S3/R2, que comparte la misma interfaz.
 */
const DIR = join(tmpdir(), 'restaurante-demo-test-uploads', randomBytes(4).toString('hex'))
const store = new LocalStorage(DIR)

const raw = { width: 1200, height: 800, channels: 3 as const, background: { r: 200, g: 60, b: 20 } }
const png = (extra: Partial<typeof raw> = {}) => sharp({ create: { ...raw, ...extra } }).png().toBuffer()
const jpeg = () => sharp({ create: raw }).jpeg().toBuffer()
const webp = () => sharp({ create: raw }).webp().toBuffer()
const code = (p: Promise<unknown>) => p.then(() => null, (e) => ({ status: e.statusCode, code: e.code }))

// Imágenes distintas por semilla (el hash del resultado cambia con el color)
const imgs: Record<number, Buffer> = {}
const img = (n: number) => imgs[n]!
let a: TestTenant
let b: TestTenant

beforeAll(async () => {
  setFileStorage(store)
  for (const n of [1, 2, 3, 4]) imgs[n] = await sharp({ create: { ...raw, background: { r: n * 40, g: 90, b: 30 } } }).png().toBuffer()
  a = await createTenant('logoa')
  b = await createTenant('logob')
})
afterAll(() => setFileStorage(null))

describe('processLogo', () => {
  for (const [name, make] of [['PNG', png], ['JPEG', jpeg], ['WebP', webp]] as const) {
    it(`${name} válido: sale WebP de máx. 512 px`, async () => {
      const { data, sha8 } = await processLogo(await make())
      const meta = await sharp(data).metadata()
      expect(meta.format).toBe('webp')
      expect(Math.max(meta.width!, meta.height!)).toBe(512)
      expect(sha8).toMatch(/^[0-9a-f]{8}$/)
    })
  }

  it('no agranda una imagen pequeña', async () => {
    const { data } = await processLogo(await png({ width: 100, height: 60 }))
    expect((await sharp(data).metadata()).width).toBe(100)
  })

  it('quita EXIF y aplica la orientación', async () => {
    const withExif = await sharp({ create: { ...raw, width: 200, height: 100 } }).withMetadata({ orientation: 6, exif: { IFD0: { Copyright: 'secreto' } } }).jpeg().toBuffer()
    expect((await sharp(withExif).metadata()).orientation).toBe(6)
    const { data } = await processLogo(withExif)
    const meta = await sharp(data).metadata()
    expect(meta.exif).toBeUndefined()
    // Orientación 6 gira 90°: 200x100 pasa a 100x200
    expect([meta.width, meta.height]).toEqual([100, 200])
  })

  it('rechaza SVG, GIF y texto con extensión .png (por bytes, no por nombre)', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>')
    const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')
    for (const bad of [svg, gif, Buffer.from('esto no es una imagen.png')]) {
      expect(await code(processLogo(bad))).toEqual({ status: 415, code: 'unsupported_image' })
    }
  })

  it('rechaza más de 2 MB con 413 file_too_large', async () => {
    const big = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(MAX_LOGO_BYTES)])
    expect(await code(processLogo(big))).toEqual({ status: 413, code: 'file_too_large' })
  })

  it('PNG con cabecera válida pero corrupto: 415, no 500', async () => {
    const good = await png()
    expect(await code(processLogo(good.subarray(0, 40)))).toEqual({ status: 415, code: 'unsupported_image' })
  })

  it('límite de píxeles: una imagen enorme (>40 MP) se rechaza', async () => {
    // 8000x6000 = 48 MP de un solo color: pesa pocos KB en PNG
    const bomb = await sharp({ create: { width: 8000, height: 6000, channels: 3, background: '#fff' } }).png({ compressionLevel: 9 }).toBuffer()
    expect(bomb.length).toBeLessThan(MAX_LOGO_BYTES)
    expect(await code(processLogo(bomb))).toEqual({ status: 415, code: 'unsupported_image' })
  })
})

describe('saveLogo / removeLogo', () => {
  it('guarda el objeto, pone logoUrl con ?v= y al subir otro borra el anterior', async () => {
    const first = await a.as('admin', (ctx) => saveLogo(ctx, img(1)))
    const url1 = first.settings.brand.logoUrl!
    expect(url1).toMatch(new RegExp(`^/api/public/brand/${a.slug}/logo\\?v=[0-9a-f]{8}$`))
    const key1 = uploadedLogoKey(a.id, url1)!
    expect(key1.startsWith(`tenants/${a.id}/`)).toBe(true)
    expect((await store.get(key1))?.size).toBeGreaterThan(0)

    const second = await a.as('admin', (ctx) => saveLogo(ctx, img(2)))
    const url2 = second.settings.brand.logoUrl!
    expect(url2).not.toBe(url1)
    expect(await store.get(key1)).toBeNull()
    expect(await store.get(uploadedLogoKey(a.id, url2)!)).not.toBeNull()
  })

  it('subir el mismo archivo dos veces no borra lo que acaba de guardar', async () => {
    await a.as('admin', (ctx) => saveLogo(ctx, img(3)))
    const again = await a.as('admin', (ctx) => saveLogo(ctx, img(3)))
    expect(await store.get(uploadedLogoKey(a.id, again.settings.brand.logoUrl)!)).not.toBeNull()
  })

  it('removeLogo deja logoUrl en null y borra el objeto', async () => {
    const key = uploadedLogoKey(a.id, (await a.as('admin', (ctx) => getSettings(ctx))).settings.brand.logoUrl)!
    const r = await a.as('admin', (ctx) => removeLogo(ctx))
    expect(r.settings.brand.logoUrl).toBeNull()
    expect(await store.get(key)).toBeNull()
  })

  it('un tenant no lee ni borra el logo de otro', async () => {
    await a.as('admin', (ctx) => saveLogo(ctx, img(4)))
    const sa = await a.as('admin', (ctx) => getSettings(ctx))
    const keyA = uploadedLogoKey(a.id, sa.settings.brand.logoUrl)!

    // b sin logo propio: la ruta pública (resuelve por slug → su propia clave) no sirve nada
    expect(await b.as('admin', (ctx) => readLogo(ctx))).toBeNull()
    // b con el logoUrl de a copiado: la clave se arma con el tenant de b, no con el slug del texto
    await b.as('admin', (ctx) => import('../server/domain/admin').then((m) => m.updateSettings(ctx, { brand: { logoUrl: sa.settings.brand.logoUrl } })))
    expect(await b.as('admin', (ctx) => readLogo(ctx))).toBeNull()
    expect(uploadedLogoKey(b.id, sa.settings.brand.logoUrl)).not.toBe(keyA)
    // y al quitarlo, no toca el objeto de a
    await b.as('admin', (ctx) => removeLogo(ctx))
    expect(await store.get(keyA)).not.toBeNull()
    expect(await a.as('admin', (ctx) => readLogo(ctx))).not.toBeNull()
  })

  it('logoUrl externo o del sitio no tiene clave de almacenamiento', () => {
    expect(uploadedLogoKey(a.id, 'https://example.com/x.png')).toBeNull()
    expect(uploadedLogoKey(a.id, '/brand/logo.svg')).toBeNull()
    expect(uploadedLogoKey(a.id, null)).toBeNull()
    expect(logoKey(a.id, 'abcd1234')).toBe(`tenants/${a.id}/logo-abcd1234.webp`)
  })
})

describe('LocalStorage', () => {
  it('bloquea ../ y rutas absolutas fuera del directorio', async () => {
    await expect(store.put('../escape.webp', Buffer.from('x'), 'image/webp')).rejects.toThrow(/fuera del directorio/)
    await expect(store.get('../../package.json')).rejects.toThrow(/fuera del directorio/)
    await expect(store.remove('tenants/../../x')).rejects.toThrow(/fuera del directorio/)
    await expect(store.get('/etc/passwd')).rejects.toThrow(/fuera del directorio/)
    // Directorio hermano con el mismo prefijo de nombre
    await expect(new LocalStorage(DIR).get(`../${DIR.split(/[\\/]/).pop()}-otro/x`)).rejects.toThrow(/fuera del directorio/)
  })

  it('get de una clave inexistente devuelve null', async () => {
    expect(await store.get('tenants/nadie/logo-00000000.webp')).toBeNull()
  })
})

