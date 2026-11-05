import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { getSettings, updateSettings } from '../server/domain/admin'
import { DEMO_SETTINGS } from '../server/db/seed-data'
import { newTenantSettings } from '../server/db/provision'
import { fontPairKey } from '../server/utils/schemas'
import { FONT_PAIRS, FONT_PAIR_KEYS, brandStyle, brandVars, resolveFontPair, usesComalKit } from '../shared/utils/brand'
import { createTenant, type TestTenant } from './helpers'

describe('par tipográfico del bar', () => {
  it('main.css declara cada familia de los pares (sin eso @nuxt/fonts no genera su @font-face)', () => {
    const css = readFileSync(new URL('../app/assets/css/main.css', import.meta.url), 'utf8') + readFileSync(new URL('../app/assets/css/tokens.css', import.meta.url), 'utf8')
    for (const pair of Object.values(FONT_PAIRS)) {
      for (const f of [pair.display.family, pair.script.family]) {
        const name = f.split(',')[0]!.trim().replace(/['"]/g, '')
        // Vale un font-family directo o una variable --font-* de @theme (así llega Figtree)
        const re = new RegExp(`(font-family|--font-[a-z-]+)\\s*:[^;]*['"]?${name}['"]?`)
        expect(css, `falta font-family: ${name}`).toMatch(re)
      }
    }
  })

  it('el esquema solo acepta claves de la lista cerrada', () => {
    for (const k of FONT_PAIR_KEYS) expect(fontPairKey.safeParse(k).success).toBe(true)
    for (const bad of ['Comic Sans', 'Bebas Neue', '', 'NEUTRA', 'neutra; x', 42, null]) expect(fontPairKey.safeParse(bad).success).toBe(false)
  })

  it('cada clave tiene su par definido', () => {
    expect(Object.keys(FONT_PAIRS).sort()).toEqual([...FONT_PAIR_KEYS].sort())
  })

  it('resuelve: fonts guardado > kit /brand/ = comal > neutra', () => {
    expect(resolveFontPair({ fonts: 'bistro', logoUrl: '/brand/logo.svg' })).toBe('bistro')
    expect(resolveFontPair({ fonts: 'neutra', logoUrl: '/brand/logo.svg' })).toBe('neutra')
    expect(resolveFontPair({ logoUrl: '/brand/logo.svg' })).toBe('comal')
    expect(resolveFontPair({ fonts: null, logoUrl: '/brand/logo.svg' })).toBe('comal')
    expect(resolveFontPair({ logoUrl: '/api/public/brand/otro/logo?v=abcdef01' })).toBe('neutra')
    expect(resolveFontPair({ logoUrl: null })).toBe('neutra')
    expect(resolveFontPair({ fonts: 'inventada', logoUrl: null })).toBe('neutra')
    expect(resolveFontPair(null)).toBe('neutra')
    expect(usesComalKit({ logoUrl: '/brand/logo.svg' })).toBe(true)
    expect(usesComalKit({ logoUrl: 'https://x.co/brand/logo.svg' })).toBe(false)
  })

  it('genera solo variables --tenant-* para display y script', () => {
    const c = brandVars(undefined, 'comal')
    expect(Object.keys(c).every((k) => k.startsWith('--tenant-'))).toBe(true)
    expect(c['--tenant-font-display']).toContain('Bebas Neue')
    expect(c['--tenant-font-script']).toContain('Kaushan Script')
    expect(c['--tenant-display-weight']).toBe('400')
    const n = brandVars({ primary: '#1E4A2A' }, 'neutra')
    expect(n['--tenant-font-display']).toContain('Figtree')
    expect(n['--tenant-display-weight']).toBe('800')
    expect(n['--tenant-brand']).toBe('#1E4A2A')
    expect(brandVars({ primary: '#1E4A2A' })['--tenant-font-display']).toBeUndefined()
    expect(brandStyle(null, 'taller')).toContain('--tenant-font-display:\'Barlow Condensed\'')
  })

  it('Comal Azul guarda fonts comal y un bar nuevo no trae fonts', () => {
    expect(DEMO_SETTINGS.brand.fonts).toBe('comal')
    const s = newTenantSettings({ name: 'Bar Nuevo', cashier: true, qrOrdering: false, publicMenu: false })
    expect(s.brand.fonts).toBeUndefined()
    expect(resolveFontPair(s.brand)).toBe('neutra')
  })
})

describe('guardado del par', () => {
  let T: TestTenant
  beforeAll(async () => { T = await createTenant('fonts') })
  afterAll(() => closeDb())

  it('updateSettings guarda fonts y un PATCH sin fonts lo conserva', async () => {
    await T.as('admin', (ctx) => updateSettings(ctx, { brand: { fonts: 'bistro' } }))
    await T.as('admin', (ctx) => updateSettings(ctx, { brand: { tagline: 'Hola' } }))
    const s = await T.as('admin', (ctx) => getSettings(ctx))
    expect(s.settings.brand.fonts).toBe('bistro')
  })
})
