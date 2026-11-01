import { describe, expect, it } from 'vitest'
import { matchesChannels } from '../server/domain/channels'
import { lineAmounts, suggestedTip, taxIncluded } from '../server/domain/money'
import { quickNoteApplies, validateModifiers } from '../server/domain/orders'
import { deriveTableState } from '../server/domain/tables'
import { localDateKey, nextLocalMidnight, startOfLocalDay } from '../server/domain/time'

describe('dinero e impuestos', () => {
  it('INC 8 % contenido en el precio', () => {
    expect(taxIncluded(10800, 800)).toBe(800)
    expect(taxIncluded(21000, 800)).toBe(1556)
    expect(taxIncluded(5000, 0)).toBe(0)
  })
  it('línea con modificadores', () => {
    expect(lineAmounts(27000, [5000, 3000], 2, 'INC8')).toMatchObject({ unitWithMods: 35000, lineTotal: 70000, taxAmount: 5185 })
  })
  it('propina sugerida 10 % de la base sin impuesto', () => {
    expect(suggestedTip(50000)).toBe(5000)
  })
})

describe('zona horaria America/Bogota', () => {
  const tz = 'America/Bogota'
  it('inicio del día y medianoche siguiente', () => {
    const at = new Date('2026-11-01T03:30:00Z') // 31-oct 22:30 en Bogotá
    expect(localDateKey(at, tz)).toBe('2026-10-31')
    expect(startOfLocalDay(at, tz).toISOString()).toBe('2026-10-31T05:00:00.000Z')
    expect(nextLocalMidnight(at, tz).toISOString()).toBe('2026-11-01T05:00:00.000Z')
  })
})

describe('modificadores', () => {
  const groups = [
    { id: 'g1', name: 'Término', minSelect: 1, maxSelect: 1, modifiers: [{ id: 'a' }, { id: 'b' }] },
    { id: 'g2', name: 'Quitar', minSelect: 0, maxSelect: 2, modifiers: [{ id: 'x' }, { id: 'y' }, { id: 'z' }] }
  ]
  it('exige el mínimo y respeta el máximo', () => {
    expect(() => validateModifiers('Birria', groups, [])).toThrow(/Término/)
    expect(() => validateModifiers('Birria', groups, ['a', 'b'])).toThrow(/Término/)
    expect(() => validateModifiers('Birria', groups, ['a', 'x', 'y', 'z'])).toThrow(/Quitar/)
    expect(validateModifiers('Birria', groups, ['a', 'x'])).toEqual(['a', 'x'])
  })
  it('rechaza modificadores de otro producto', () => {
    expect(() => validateModifiers('Birria', groups, ['a', 'otro'])).toThrow(/no aplican/)
  })
})

describe('estado derivado de la mesa', () => {
  it('prioridad: pidió cuenta > en cocina (sin recoger) > ocupada > libre', () => {
    expect(deriveTableState(undefined, [])).toBe('libre')
    expect(deriveTableState({ billRequestedAt: null }, [{ status: 'draft' }])).toBe('ocupada')
    expect(deriveTableState({ billRequestedAt: null }, [{ status: 'picked_up' }])).toBe('ocupada')
    expect(deriveTableState({ billRequestedAt: null }, [{ status: 'sent' }, { status: 'picked_up' }])).toBe('en_cocina')
    expect(deriveTableState({ billRequestedAt: new Date() }, [{ status: 'sent' }])).toBe('pidio_cuenta')
  })
})

describe('canales SSE', () => {
  it('kitchen escucha todas las estaciones y la difusión kitchen llega a cada estación', () => {
    expect(matchesChannels(['kitchen:abc'], ['kitchen'])).toBe(true)
    expect(matchesChannels(['kitchen'], ['kitchen:abc'])).toBe(true)
    expect(matchesChannels(['kitchen:abc'], ['kitchen:def'])).toBe(false)
    expect(matchesChannels(['cashier'], ['waiter', 'menu'])).toBe(false)
  })
})

describe('notas rápidas', () => {
  const p = { id: 'p1', categoryId: 'c1' }
  it('aplican por alcance global, categoría o producto', () => {
    expect(quickNoteApplies({ scope: 'global', categoryId: null, productId: null }, p)).toBe(true)
    expect(quickNoteApplies({ scope: 'category', categoryId: 'c1', productId: null }, p)).toBe(true)
    expect(quickNoteApplies({ scope: 'category', categoryId: 'c2', productId: null }, p)).toBe(false)
    expect(quickNoteApplies({ scope: 'product', categoryId: null, productId: 'p1' }, p)).toBe(true)
    expect(quickNoteApplies({ scope: 'product', categoryId: null, productId: 'p2' }, p)).toBe(false)
  })
})
