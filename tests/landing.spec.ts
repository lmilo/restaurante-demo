import { describe, expect, it } from 'vitest'
import { hasDeviceCookie } from '../shared/utils/deviceHint'
import { LIST_PRICES, listMonthly } from '../shared/utils/pricing'

const ID = '0b6f7c1e-3a52-4d0e-9a35-5c1f2f3d9a10'

describe('landing: ¿este navegador es un equipo de un bar?', () => {
  it('reconoce la cookie por tenant, la pista del último bar y la cookie única vieja', () => {
    expect(hasDeviceCookie(`theme=a; device_${ID}=abc123`)).toBe(true)
    expect(hasDeviceCookie('device_tenant=comal')).toBe(true)
    expect(hasDeviceCookie('a=1; device=abc')).toBe(true)
  })
  it('un visitante sin cookies de equipo (o solo con otras) ve la landing', () => {
    expect(hasDeviceCookie(undefined)).toBe(false)
    expect(hasDeviceCookie('')).toBe(false)
    expect(hasDeviceCookie('nuxt-session=zzz; _ga=1')).toBe(false)
    expect(hasDeviceCookie('mydevice=1; xdevice_tenant=a')).toBe(false)
    expect(hasDeviceCookie('device_tenant=')).toBe(false)
    expect(hasDeviceCookie('device_otra=abc')).toBe(false)
  })
})

describe('landing: precios de lista', () => {
  it('coinciden con PLANES.md y «Todo» es más barato que sumar las partes', () => {
    expect(LIST_PRICES).toEqual({ base: 99000, qrOrdering: 29000, cashier: 39000, all: 149000, installation: 800000 })
    expect(listMonthly({ cashier: true, qrOrdering: true }, LIST_PRICES)).toBe(149000)
    expect(LIST_PRICES.base + LIST_PRICES.qrOrdering + LIST_PRICES.cashier).toBe(167000)
  })
})
