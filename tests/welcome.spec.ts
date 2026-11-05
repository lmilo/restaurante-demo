import { describe, expect, it } from 'vitest'
import { welcomeSteps, type WelcomeInput } from '../shared/utils/welcome'

const base: WelcomeInput = {
  brand: { logoUrl: null, colors: { primary: '#18181B', secondary: '#3F3D39', accent: '#EEEBE3' } },
  productCount: 0,
  tableCount: 0,
  activeDeviceCount: 1,
  qrOrdering: true
}
const done = (i: WelcomeInput) => welcomeSteps(i).filter((s) => s.done).map((s) => s.id)

describe('lista de bienvenida', () => {
  it('un bar recién activado no tiene nada hecho', () => {
    expect(done(base)).toEqual([])
  })
  it('logo o colores propios completan la marca; los neutros en minúscula no', () => {
    expect(done({ ...base, brand: { ...base.brand, logoUrl: '/x.webp' } })).toEqual(['brand'])
    expect(done({ ...base, brand: { colors: { primary: '#c0392b', secondary: '#3F3D39', accent: '#EEEBE3' } } })).toEqual(['brand'])
    expect(done({ ...base, brand: { colors: { primary: '#18181b', secondary: '#3f3d39', accent: '#eeebe3' } } })).toEqual([])
  })
  it('carta, mesas y más de un equipo', () => {
    expect(done({ ...base, productCount: 1, tableCount: 3, activeDeviceCount: 2 })).toEqual(['menu', 'tables', 'devices'])
  })
})
