import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { DEMO_SETTINGS } from '../server/db/seed-data'
import { newTenantSettings } from '../server/db/provision'
import { SUSPENDED_MESSAGE } from '../server/domain/accountStatus'
import { createCategory, createUser, getSettings, updateSettings } from '../server/domain/admin'
import { assertBrandPatchAllowed, ownLogoUrl } from '../server/domain/brandPolicy'
import { barResolved, decideAuthTenant } from '../server/domain/deviceTenant'
import { assertWritable } from '../server/domain/accountStatus'
import { brandStyle, resolveFontPair, usesComalKit } from '../shared/utils/brand'
import { createTenant, setTestStatus, type TestTenant } from './helpers'

const ROOT = join(import.meta.dirname, '..')

describe('B6: kit de Comal Azul solo con bandera', () => {
  it('la semilla de Comal Azul lo trae; un bar nuevo no', () => {
    expect(DEMO_SETTINGS.brand.kit).toBe('comal')
    const s = newTenantSettings({ name: 'Bar Nuevo', cashier: true, qrOrdering: false, publicMenu: false })
    expect(s.brand.kit).toBeUndefined()
    expect(usesComalKit(s.brand)).toBe(false)
  })

  it('una ruta /brand/ ya no da el kit: solo brand.kit', () => {
    const lookalike = { logoUrl: '/brand/logo.svg', fonts: undefined } as never
    expect(usesComalKit(lookalike)).toBe(false)
    expect(resolveFontPair(lookalike)).toBe('neutra')
    expect(resolveFontPair({ kit: 'comal' })).toBe('comal')
  })

  it('la regla vive solo en usesComalKit: ningún componente lee logoUrl para decidirlo', () => {
    expect(readFileSync(join(ROOT, 'shared/utils/brand.ts'), 'utf8')).not.toMatch(/startsWith\('\/brand\//)
  })
})

describe('B6: PATCH de marca', () => {
  const own = { slug: 'mi-bar', currentLogoUrl: null as string | null }

  it('brand.kit se rechaza con 403', () => {
    expect(() => assertBrandPatchAllowed({ brand: { kit: 'comal' } }, own)).toThrowError(expect.objectContaining({ statusCode: 403, code: 'brand_kit_platform_only' }))
    expect(() => assertBrandPatchAllowed({ brand: { name: 'X', kit: null } }, own)).toThrowError(expect.objectContaining({ statusCode: 403 }))
  })

  it('logoUrl /brand/…, el de otro bar y URLs externas dan 400', () => {
    for (const bad of ['/brand/logo.svg', '/api/public/brand/demo-simple/logo?v=abcdef01', 'https://ok.example/x.png', 'https://ok.example/x.png?q=1', '/api/admin/users', '//evil.test/x.png']) {
      expect(() => assertBrandPatchAllowed({ brand: { logoUrl: bad } }, own), bad).toThrowError(expect.objectContaining({ statusCode: 400, code: 'invalid_logo_url' }))
    }
  })

  it('acepta el logo propio subido, null y reenviar el valor que ya tiene (Comal Azul guarda /brand/logo.svg)', () => {
    expect(ownLogoUrl('/api/public/brand/mi-bar/logo?v=abcdef01', 'mi-bar')).toBe(true)
    expect(() => assertBrandPatchAllowed({ brand: { logoUrl: '/api/public/brand/mi-bar/logo?v=abcdef01' } }, own)).not.toThrow()
    expect(() => assertBrandPatchAllowed({ brand: { logoUrl: null } }, own)).not.toThrow()
    expect(() => assertBrandPatchAllowed({ brand: { name: 'Otro nombre' } }, own)).not.toThrow()
    expect(() => assertBrandPatchAllowed({ brand: { logoUrl: '/brand/logo.svg' } }, { slug: 'demo', currentLogoUrl: '/brand/logo.svg' })).not.toThrow()
  })

  it('un PATCH normal conserva brand.kit', async () => {
    const t = await createTenant('kit')
    expect((await t.as('admin', (ctx) => getSettings(ctx))).settings.brand.kit).toBe('comal')
    await t.as('admin', (ctx) => updateSettings(ctx, { brand: { tagline: 'Hola' } }))
    expect((await t.as('admin', (ctx) => getSettings(ctx))).settings.brand.kit).toBe('comal')
  })

  afterAll(() => closeDb())
})

describe('B6: sin bar resuelto no hay marca de ningún bar', () => {
  const none = { valid: [], defaultSlug: 'demo' }
  it('sin ?tenant= y sin equipo vigente el bar por defecto solo sirve para autorizar, no para pintar', () => {
    const d = decideAuthTenant({ ...none })
    expect(d).toEqual({ kind: 'enroll', slug: 'demo' })
    expect(barResolved(undefined, d)).toBe(false)
  })
  it('con ?tenant= la marca es pública; con equipo vigente también', () => {
    expect(barResolved('otro-bar', decideAuthTenant({ ...none, explicit: 'otro-bar' }))).toBe(true)
    expect(barResolved(undefined, decideAuthTenant({ ...none, valid: [{ tenantId: 'x', slug: 'demo' }] }))).toBe(true)
  })
  it('sin marca el <html style> no lleva variables de bar', () => {
    expect(brandStyle(undefined, null)).toBe('')
  })
  it('/activar no resuelve marca (app.vue) y el endpoint de marca exige bar resuelto', () => {
    expect(readFileSync(join(ROOT, 'app/app.vue'), 'utf8')).toContain("route.path.startsWith('/activar/')")
    expect(readFileSync(join(ROOT, 'server/api/public/brand.get.ts'), 'utf8')).toContain('!barResolved')
  })
})

describe('B6: cuenta pausada', () => {
  let t: TestTenant
  beforeAll(async () => { t = await createTenant('b6p') })
  afterAll(() => closeDb())

  it('el admin crea usuario y categoría; las órdenes siguen bloqueadas con el mensaje de pedidos', async () => {
    await setTestStatus(t, 'suspended')
    try {
      const u = await t.as('admin', (ctx) => createUser(ctx, { name: 'Nueva Mesera', role: 'mesero', pin: '4321' } as never))
      expect(u).toBeTruthy()
      const c = await t.as('admin', (ctx) => createCategory(ctx, { name: 'Categoría B6' }))
      expect(c).toBeTruthy()
      await expect(t.as('mesera', (ctx) => assertWritable(ctx))).rejects.toMatchObject({ statusCode: 423, code: 'tenant_suspended', message: SUSPENDED_MESSAGE })
      expect(SUSPENDED_MESSAGE).toMatch(/pedidos nuevos/)
    } finally {
      await setTestStatus(t, 'active')
    }
  })

  it('el stream público por token de mesa también se cierra', () => {
    const src = readFileSync(join(ROOT, 'server/api/public/stream/[qrToken].get.ts'), 'utf8')
    expect(src).toContain('assertWritable')
  })

  it('el mapa de la mesera deshabilita abrir mesa y enviar con el motivo', () => {
    expect(readFileSync(join(ROOT, 'app/components/mesera/TableMap.vue'), 'utf8')).toContain('useAccountPaused')
    expect(readFileSync(join(ROOT, 'app/components/mesera/ConfirmSend.vue'), 'utf8')).toContain('paused')
  })
})
