/** Lista de bienvenida del admin: qué falta para dejar el bar listo. Pura, se calcula con lo que ya dan las APIs del admin */

/** Colores con los que nace un bar (`newTenantSettings` en server/db/provision.ts): si siguen así, la marca no se ha tocado */
export const NEUTRAL_BRAND_COLORS = { primary: '#18181B', secondary: '#3F3D39', accent: '#EEEBE3' } as const

export interface WelcomeInput {
  brand: { logoUrl?: string | null; colors?: { primary?: string; secondary?: string; accent?: string } | null }
  productCount: number
  tableCount: number
  /** Equipos autorizados que no están revocados */
  activeDeviceCount: number
  qrOrdering: boolean
}

export type WelcomeStepId = 'brand' | 'menu' | 'tables' | 'devices'

export interface WelcomeStep {
  id: WelcomeStepId
  done: boolean
}

const same = (a: string | undefined, b: string) => (a ?? b).toLowerCase() === b.toLowerCase()

export function brandCustomized(brand: WelcomeInput['brand']): boolean {
  if (brand.logoUrl) return true
  const c = brand.colors
  if (!c) return false
  return !(same(c.primary, NEUTRAL_BRAND_COLORS.primary) && same(c.secondary, NEUTRAL_BRAND_COLORS.secondary) && same(c.accent, NEUTRAL_BRAND_COLORS.accent))
}

export function welcomeSteps(i: WelcomeInput): WelcomeStep[] {
  return [
    { id: 'brand', done: brandCustomized(i.brand) },
    { id: 'menu', done: i.productCount >= 1 },
    { id: 'tables', done: i.tableCount >= 1 },
    { id: 'devices', done: i.activeDeviceCount > 1 }
  ]
}
