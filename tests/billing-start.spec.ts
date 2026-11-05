import { describe, expect, it } from 'vitest'
import { billingStart, defaultFreeMonths, isFreePeriod } from '../shared/utils/pricing'

describe('billingStart: primer corte en o después de activación + meses gratis', () => {
  it('ejemplos de negocio', () => {
    expect(billingStart('2026-11-05', 2, 5)).toBe('2027-01-05')
    expect(billingStart('2026-11-20', 2, 5)).toBe('2027-02-05')
    expect(billingStart('2026-11-05', 3, 5)).toBe('2027-02-05')
    expect(billingStart('2026-11-05', 0, 5)).toBe('2026-11-05')
  })

  it('0 meses: si el corte ya pasó este mes, el siguiente', () => {
    expect(billingStart('2026-11-20', 0, 5)).toBe('2026-12-05')
    expect(billingStart('2026-11-01', 0, 5)).toBe('2026-11-05')
  })

  it('cruza fin de año y 12 meses', () => {
    expect(billingStart('2026-12-31', 2, 5)).toBe('2027-03-05')
    expect(billingStart('2026-12-03', 1, 5)).toBe('2027-01-05')
    expect(billingStart('2026-11-05', 12, 5)).toBe('2027-11-05')
    expect(billingStart('2026-11-06', 12, 5)).toBe('2027-12-05')
  })

  it('febrero: el mes destino sin ese día usa su último día', () => {
    // 31 dic + 2 meses = 28 feb 2027 (no bisiesto) > corte 5 → 5 mar
    expect(billingStart('2026-12-31', 2, 5)).toBe('2027-03-05')
    // 31 dic + 2 meses con corte 28: 28 feb <= 28 → 28 feb
    expect(billingStart('2026-12-31', 2, 28)).toBe('2027-02-28')
    // bisiesto 2028: 29 dic + 2 = 29 feb; con corte 28 pasa a marzo
    expect(billingStart('2027-12-29', 2, 28)).toBe('2028-03-28')
    expect(billingStart('2027-12-28', 2, 28)).toBe('2028-02-28')
  })

  it('un Date se lee en Bogotá (UTC-5), no en UTC', () => {
    // 2026-11-06 02:00Z es el 5 nov a las 21:00 en Bogotá
    expect(billingStart(new Date('2026-11-06T02:00:00Z'), 2, 5)).toBe('2027-01-05')
    expect(billingStart(new Date('2026-11-06T05:00:00Z'), 2, 5)).toBe('2027-02-05')
  })

  it('defaults y periodo gratis', () => {
    expect(defaultFreeMonths('fundador')).toBe(3)
    expect(defaultFreeMonths('pago')).toBe(2)
    expect(isFreePeriod('2027-01-05', '2027-01-04')).toBe(true)
    expect(isFreePeriod('2027-01-05', '2027-01-05')).toBe(false)
    expect(isFreePeriod(null, '2027-01-04')).toBe(false)
  })
})
