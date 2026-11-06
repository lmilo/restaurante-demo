import { describe, expect, it } from 'vitest'
import { chargeAmount, listMonthly, monthlyFor, planOf, type Prices } from '../shared/utils/pricing'
import { parsePesos } from '../shared/utils/money'
import { activationMessage, barSlug, fechaCorta, haceCuanto, pesos, rebaseUrl, SLUG_PATTERN, whatsappDigits, whatsappUrl } from '../shared/utils/platformUi'

const prices: Prices = { base: 99_000, qrOrdering: 29_000, cashier: 39_000, all: 149_000, installation: 800_000 }

describe('precio de lista (compartido con el asistente de /plataforma)', () => {
  it('suma la base y los módulos; «todo» tiene precio propio', () => {
    expect(listMonthly({ cashier: false, qrOrdering: false }, prices)).toBe(99_000)
    expect(listMonthly({ cashier: false, qrOrdering: true }, prices)).toBe(128_000)
    expect(listMonthly({ cashier: true, qrOrdering: false }, prices)).toBe(138_000)
    expect(listMonthly({ cashier: true, qrOrdering: true }, prices)).toBe(149_000)
    expect(planOf({ cashier: true, qrOrdering: true })).toBe('todo')
  })
  it('demo no paga, el pactado manda y la segunda sede solo descuenta sobre la lista', () => {
    const m = { cashier: true, qrOrdering: true }
    expect(monthlyFor({ kind: 'demo', priceOverride: null, secondSite: false }, m, prices)).toBe(0)
    expect(monthlyFor({ kind: 'fundador', priceOverride: 150_000, secondSite: true }, m, prices)).toBe(150_000)
    expect(monthlyFor({ kind: 'pago', priceOverride: null, secondSite: true }, m, prices)).toBe(119_200)
    expect(chargeAmount({ billingCycle: 'annual' }, 150_000)).toBe(1_500_000)
  })
})

describe('utilidades del panel', () => {
  it('barSlug quita tildes y signos y cabe en el patrón', () => {
    expect(barSlug('Bar La 70 · Éxito')).toBe('bar-la-70-exito')
    expect(barSlug('  ¡Ñandú!  ')).toBe('nandu')
    expect(SLUG_PATTERN.test(barSlug('A'.repeat(80)))).toBe(true)
    expect(barSlug('A'.repeat(80)).length).toBe(41)
  })
  it('pesos y parsePesos', () => {
    expect(pesos(150000)).toBe('$150.000')
    expect(pesos(null)).toBe('—')
    expect(parsePesos('$ 150.000')).toBe(150000)
    expect(parsePesos('')).toBeNull()
  })
  it('fechas', () => {
    expect(fechaCorta('2026-11-05')).toBe('5 nov 2026')
    const t = Date.parse('2026-11-05T12:00:00Z')
    expect(haceCuanto(null, t)).toBe('Nunca')
    expect(haceCuanto('2026-11-05T11:00:00Z', t)).toBe('Hace 1 h')
    expect(haceCuanto('2026-11-03T12:00:00Z', t)).toBe('Hace 2 días')
  })
  it('WhatsApp: indicativo 57 a un celular de 10 dígitos y texto codificado', () => {
    expect(whatsappDigits('300 123 4567')).toBe('573001234567')
    expect(whatsappDigits('+57 300 123 4567')).toBe('573001234567')
    const msg = activationMessage({ contactName: 'Laura Gómez', barName: 'Bar Uno', url: 'https://x.co/activar/abc' })
    expect(msg).toContain('Hola Laura, te escribimos de Otra Ronda.')
    expect(activationMessage({ contactName: null, senderName: 'Ana María', barName: 'Bar Uno', url: 'u' })).toMatch(/^Hola, soy Ana de Otra Ronda\./)
    expect(msg).toContain('48 horas')
    expect(msg).not.toMatch(/usted|vos|tenant/i)
    expect(whatsappUrl('3001234567', msg)).toMatch(/^https:\/\/wa\.me\/573001234567\?text=/)
  })
  it('rebaseUrl cambia solo el origin', () => {
    expect(rebaseUrl('http://localhost:3210/activar/tok?x=1', 'https://a.trycloudflare.com')).toBe('https://a.trycloudflare.com/activar/tok?x=1')
  })
})
