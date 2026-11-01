import { TAX_RATE_BPS, type TaxCode } from '../../shared/types'

/** Impuesto contenido en un valor con impuesto incluido (el precio de carta ya incluye el INC). */
export function taxIncluded(gross: number, rateBps: number): number {
  if (rateBps === 0) return 0
  return Math.round((gross * rateBps) / (10000 + rateBps))
}

export function lineAmounts(unitPrice: number, modifierDeltas: number[], qty: number, taxCode: TaxCode) {
  const unitWithMods = unitPrice + modifierDeltas.reduce((a, b) => a + b, 0)
  const lineTotal = unitWithMods * qty
  const taxRateBps = TAX_RATE_BPS[taxCode]
  return { unitWithMods, lineTotal, taxRateBps, taxAmount: taxIncluded(lineTotal, taxRateBps) }
}

/** Propina sugerida: 10 % de la base sin impuesto (la propina no hace parte de la base del INC) */
export const TIP_SUGGESTED_BPS = 1000
export function suggestedTip(baseWithoutTax: number): number {
  return Math.round((baseWithoutTax * TIP_SUGGESTED_BPS) / 10000)
}
