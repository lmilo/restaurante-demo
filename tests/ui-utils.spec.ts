import { describe, expect, it } from 'vitest'
import { brandIssues, brandVars, contrast, lightenUntil, onColor } from '../shared/utils/brand'
import { formatMoney, formatMoneyCompact } from '../shared/utils/money'
import { formatElapsed, urgencyFor } from '../shared/utils/time'
import { uuidv7 } from '../shared/utils/uuid'
import { PAGE_ROLES, homeFor } from '../shared/utils/roles'

describe('utilidades de UI compartidas', () => {
  it('dinero en el formato de BRAND.md', () => {
    expect(formatMoney(18000)).toBe('$ 18.000')
    expect(formatMoney(0)).toBe('$ 0')
    expect(formatMoney(-12000)).toBe('-$ 12.000')
    expect(formatMoney(null)).toBe('—')
    expect(formatMoneyCompact(2_400_000)).toBe('$ 2,4 M')
    expect(formatMoneyCompact(186_000)).toBe('$ 186 mil')
    expect(formatMoneyCompact(9_500)).toBe('$ 9.500')
  })

  it('contraste y texto sobre la marca (TOKENS.md)', () => {
    // Pares de _branding/TOKENS.md §Contraste
    expect(contrast('#1F6E8C', '#FFFFFF')).toBeCloseTo(5.73, 1)
    expect(contrast('#1E4A2A', '#FBF4E8')).toBeCloseTo(9.29, 1)
    expect(contrast('#FFFFFF', '#E89219')).toBeLessThan(3)
    expect(onColor('#1E4A2A')).toBe('#FFFFFF')
    expect(onColor('#F7CA50')).toBe('#1C1F20')
    expect(contrast(lightenUntil('#1E4A2A'), '#17201A')).toBeGreaterThanOrEqual(4.5)
  })

  it('la marca solo escribe variables --tenant-* y valida AA', () => {
    const vars = brandVars({ primary: '#1E4A2A', secondary: '#1F6E8C' })
    expect(Object.keys(vars).every((k) => k.startsWith('--tenant-'))).toBe(true)
    expect(vars['--tenant-on-brand']).toBe('#FFFFFF')
    expect(brandVars({ primary: 'rojo' })).toEqual({})
    // Verde comal como texto sobre arena falla (2,39): el admin lo rechaza
    expect(brandIssues({ primary: '#7BAF3F', secondary: '#1F6E8C' })).toEqual(['primary'])
  })

  it('cronómetro y urgencia con la misma regla que el servidor', () => {
    expect(formatElapsed(0)).toBe('00:00')
    expect(formatElapsed(25 * 60 + 10)).toBe('25:10')
    expect(formatElapsed(3600 + 5)).toBe('1:00:05')
    const t = { warnMin: 8, lateMin: 15 }
    expect(urgencyFor(7 * 60 + 59, t)).toBe('ok')
    expect(urgencyFor(8 * 60, t)).toBe('warn')
    expect(urgencyFor(15 * 60, t)).toBe('late')
  })

  it('UUIDv7 ordenable por tiempo', () => {
    const a = uuidv7()
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(new Set(Array.from({ length: 50 }, uuidv7)).size).toBe(50)
  })

  it('cada rol tiene casa y entra a su pantalla', () => {
    expect(homeFor('mesero')).toBe('/mesera')
    expect(homeFor(null)).toBe('/login')
    expect(PAGE_ROLES.cocina).toContain('cocina')
    expect(PAGE_ROLES.dashboard).not.toContain('cajero')
  })
})
