import { describe, expect, it } from 'vitest'
import { checkCharge, chargeBody, equalDue, equalProgress, expectedCash, suggestedTip, tipAmount, type TenderRow } from '../app/composables/caja/payment'

const row = (p: Partial<TenderRow>): TenderRow => ({ uid: 'x', method: 'efectivo', amount: null, reference: '', received: null, ...p })

describe('reglas de cobro de la caja', () => {
  it('partes iguales: ceil y la última paga el saldo', () => {
    expect(equalDue(100_000, 3, 0)).toBe(33_334)
    expect(equalDue(66_666, 3, 1)).toBe(33_333)
    expect(equalDue(33_333, 3, 2)).toBe(33_333)
    expect(equalProgress([{ chargeId: 'a', splitKind: 'equal:3' }, { chargeId: 'a', splitKind: 'equal:3' }, { chargeId: 'b', splitKind: 'equal:3' }])).toEqual({ parts: 3, paid: 2 })
    expect(equalProgress([{ chargeId: 'a', splitKind: 'seat:1' }])).toBeNull()
  })

  it('propina sugerida: 10 % de la base sin INC, con tope', () => {
    const totals = { subtotal: 100_000, total: 108_000 }
    expect(suggestedTip(108_000, totals, 99_999)).toBe(10_000)
    expect(suggestedTip(54_000, totals, 99_999)).toBe(5_000)
    expect(suggestedTip(108_000, totals, 3_000)).toBe(3_000)
  })

  it('nada preseleccionado: sin elección la propina es null', () => {
    expect(tipAmount(null, 5_000)).toBeNull()
    expect(tipAmount({ kind: 'none' }, 5_000)).toBe(0)
    expect(tipAmount({ kind: 'suggested' }, 5_000)).toBe(5_000)
    expect(tipAmount({ kind: 'other', amount: null }, 5_000)).toBeNull()
  })

  it('bloquea el cobro hasta elegir propina y cuadrar montos', () => {
    const base = { due: 50_000, tipRequired: true }
    expect(checkCharge({ ...base, tip: null, tenders: [row({ amount: 50_000 })] }).reason).toBe('Elige una opción de propina')
    expect(checkCharge({ ...base, tip: 0, tenders: [row({ amount: 30_000 })] }).reason).toBe('Falta $ 20.000')
    expect(checkCharge({ ...base, tip: 0, tenders: [row({ amount: 60_000 })] }).reason).toBe('Sobra $ 10.000')
    expect(checkCharge({ ...base, tip: 0, tenders: [row({ method: 'nequi', amount: 50_000 })] }).reason).toBe('Falta la referencia de Nequi')
    expect(checkCharge({ ...base, tip: 0, tenders: [row({ method: 'nequi', amount: 50_000, reference: 'NQ123' })] }).ok).toBe(true)
  })

  it('efectivo: la propina sale del recibido y calcula el cambio', () => {
    const r = checkCharge({ due: 40_000, tip: 4_000, tipRequired: true, tenders: [row({ amount: 40_000, received: 50_000 })] })
    expect(r.ok).toBe(true)
    expect(r.change).toBe(6_000)
    expect(checkCharge({ due: 40_000, tip: 4_000, tipRequired: true, tenders: [row({ amount: 40_000, received: 42_000 })] }).ok).toBe(false)
  })

  it('arma el cuerpo con la propina en la primera fila', () => {
    const body = chargeBody({
      mode: 'items', seat: null, itemIds: ['i1'], parts: 2, tip: 3_000,
      tenders: [row({ method: 'nequi', amount: 20_000, reference: ' NQ1 ' }), row({ amount: 10_000, received: 20_000 })]
    })
    expect(body).toEqual({
      split: { kind: 'items', itemIds: ['i1'] },
      tenders: [{ method: 'nequi', amount: 20_000, reference: 'NQ1', tip: 3_000 }, { method: 'efectivo', amount: 10_000, received: 20_000 }]
    })
  })

  it('arqueo esperado', () => {
    expect(expectedCash({ openingFloat: 200_000, cashSales: 314_000, cashTips: 31_900, cashIn: 0, cashOut: 10_000 })).toBe(535_900)
  })
})
