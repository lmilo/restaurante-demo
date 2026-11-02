import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { fiscalDocuments, tenants } from '../server/db/schema'
import { addMovement, chargeOrder, closeSession, getBill, openSession } from '../server/domain/cashier'
import { addItems, createOrder, sendOrder } from '../server/domain/orders'
import { createTenant, type TestTenant } from './helpers'

/** Orden enviada: pastor (21.000) puesto 1, birria (24.000) puesto 2, 2 jamaicas (16.000) compartidas = 61.000 */
async function sentOrder(t: TestTenant) {
  const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
  await t.as('mesera', (ctx) =>
    addItems(ctx, o.id, [
      { productId: t.product('TAC-PAS'), qty: 1, seat: 1, modifierIds: [t.modifier('tortilla', 0), t.modifier('picante', 2)] },
      { productId: t.product('TAC-BIR'), qty: 1, seat: 2, modifierIds: [t.modifier('tortilla', 1), t.modifier('birria', 1), t.modifier('picante', 0)] },
      { productId: t.product('BEB-JAM'), qty: 2 }
    ])
  )
  await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
  return o.id
}

describe('caja: cobros divididos, propina y arqueo', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('caja')
  })
  afterAll(() => closeDb())

  it('arqueo: esperado = base + efectivo (con propina) + entradas − salidas; diferencia = contado − esperado', async () => {
    await t.as('cajero', (ctx) => openSession(ctx, 150000))
    await t.as('cajero', (ctx) => addMovement(ctx, { type: 'in', amount: 20000, reason: 'sencillo del banco' }))
    await t.as('cajero', (ctx) => addMovement(ctx, { type: 'out', amount: 12000, reason: 'compra de hielo' }))

    const o1 = await sentOrder(t)
    const bill = await t.as('cajero', (ctx) => getBill(ctx, o1))
    expect(bill.order.totals.total).toBe(61000)
    expect(bill.order.totals.tax).toBe(Math.round((61000 * 800) / 10800))
    expect(bill.tips).toMatchObject({ enabled: true, suggestedAmount: Math.round(bill.order.totals.subtotal * 0.1) })

    // Puesto 1 en efectivo con propina y cambio; el resto por Nequi
    const c1 = await t.as('cajero', (ctx) =>
      chargeOrder(ctx, o1, { split: { kind: 'seat', seat: 1 }, tenders: [{ method: 'efectivo', amount: 21000, tip: 2000, received: 30000 }] })
    )
    expect(c1.change).toBe(7000)
    const c2 = await t.as('cajero', (ctx) => chargeOrder(ctx, o1, { split: { kind: 'full' }, tenders: [{ method: 'nequi', amount: 40000, reference: 'NQ-001' }] }))
    expect(c2.closed).toBe(true)
    expect(c2.fiscalDocument?.number).toMatch(/^DEMO\d+$/)

    // Segunda orden: partes iguales en 3 (la última absorbe el redondeo), mixto efectivo + datáfono
    const o2 = await sentOrder(t)
    const parts = []
    for (let i = 0; i < 3; i++) {
      const due = (await t.as('cajero', (ctx) => getBill(ctx, o2))).order.totals.balance
      const amount = i === 2 ? due : Math.ceil(due / (3 - i))
      const half = Math.floor(amount / 2)
      const r = await t.as('cajero', (ctx) =>
        chargeOrder(ctx, o2, {
          split: { kind: 'equal', parts: 3 },
          tenders: [
            { method: 'efectivo', amount: half },
            { method: 'datafono', amount: amount - half, reference: `VC-00${i}` }
          ]
        })
      )
      parts.push(r.due)
    }
    expect(parts.reduce((a, b) => a + b, 0)).toBe(61000)
    expect(parts).toEqual([20334, 20333, 20333])

    const cashFromO2 = parts.reduce((a, p) => a + Math.floor(p / 2), 0)
    const expected = 150000 + 21000 + 2000 + cashFromO2 + 20000 - 12000
    const closed = await t.as('cajero', (ctx) => closeSession(ctx, { countedCash: expected - 1500, notes: 'faltante pequeño' }))
    expect(closed.expectedCash).toBe(expected)
    expect(closed.difference).toBe(-1500)
    expect(closed.byMethod.nequi.amount).toBe(40000)
    expect(closed.byMethod.datafono.amount).toBe(61000 - cashFromO2)
    expect(closed.totalTips).toBe(2000)
  })

  it('división por ítems no deja cobrar dos veces el mismo ítem', async () => {
    await t.as('cajero', (ctx) => openSession(ctx, 0))
    const o = await sentOrder(t)
    const view = (await t.as('cajero', (ctx) => getBill(ctx, o))).order
    const jamaica = view.items.find((i) => i.name === 'Agua de jamaica')!
    await t.as('cajero', (ctx) => chargeOrder(ctx, o, { split: { kind: 'items', itemIds: [jamaica.id] }, tenders: [{ method: 'breb', amount: 16000, reference: 'REF-0001' }] }))
    await expect(
      t.as('cajero', (ctx) => chargeOrder(ctx, o, { split: { kind: 'items', itemIds: [jamaica.id] }, tenders: [{ method: 'breb', amount: 16000, reference: 'REF-0001' }] }))
    ).rejects.toMatchObject({ code: 'invalid_items' })
    const after = (await t.as('cajero', (ctx) => getBill(ctx, o))).order
    expect(after.items.find((i) => i.id === jamaica.id)!.paidAmount).toBe(16000)
    expect(after.totals.balance).toBe(45000)
  })

  it('propina: tope del 10 % y rechazo si el tenant no la tiene activa', async () => {
    const o = await sentOrder(t)
    await expect(
      t.as('cajero', (ctx) => chargeOrder(ctx, o, { split: { kind: 'full' }, tenders: [{ method: 'datafono', amount: 61000, tip: 10000, reference: 'REF-0001' }] }))
    ).rejects.toMatchObject({ code: 'tip_over_cap' })
    await t.as('admin', async ({ tx }) => {
      const [row] = await tx.select().from(tenants).where(eq(tenants.id, t.id))
      await tx.update(tenants).set({ settings: { ...row!.settings, tipsEnabled: false } }).where(eq(tenants.id, t.id))
    })
    await expect(
      t.as('cajero', (ctx) => chargeOrder(ctx, o, { split: { kind: 'full' }, tenders: [{ method: 'datafono', amount: 61000, tip: 1000, reference: 'REF-0001' }] }))
    ).rejects.toMatchObject({ code: 'tips_disabled' })
  })

  it('el documento POS simulado trae INC discriminado, consecutivo y CUDE SHA-384', async () => {
    const [doc] = await t.as('cajero', ({ tx }) => tx.select().from(fiscalDocuments).limit(1))
    const p = doc!.payload as Record<string, any>
    expect(doc!.cudeCufe).toMatch(/^[0-9a-f]{96}$/)
    expect(p.simulated).toBe(true)
    expect(p.denomination).toContain('P.O.S.')
    expect(p.lines.every((l: any) => l.tax.code === '04' && l.tax.rateBps === 800)).toBe(true)
    expect(p.taxes[0].amount).toBe(p.lines.reduce((a: number, l: any) => a + l.tax.amount, 0))
    expect(p.authorization.prefix).toBe('DEMO')
    expect(p.qrUrl).toContain(doc!.cudeCufe)
  })
})
