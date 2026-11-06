import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { chargeOrder, openSession } from '../server/domain/cashier'
import { dashboardToday } from '../server/domain/dashboard'
import { assertModule, loadSettings } from '../server/domain/menu'
import { addItems, closeOrderManually, createOrder, sendOrder } from '../server/domain/orders'
import { moduleDeniedChannels } from '../server/realtime/sse'
import { surfacesFor } from '../app/utils/surfaces'
import { createTenant, setTestModules, type TestTenant } from './helpers'

const API = join(import.meta.dirname, '..', 'server', 'api')
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]))

async function setCashier(t: TestTenant, cashier: boolean) {
  await setTestModules(t, { cashier })
}

async function tableOrder(t: TestTenant, label: string, opts: { send: boolean } = { send: true }) {
  const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table(label) }))
  await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('JUG-LIM'), qty: 1 }]))
  if (opts.send) await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
  return o.id
}

describe('módulos por tenant', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('mod')
  })
  afterAll(() => closeDb())

  it('un tenant nuevo trae caja encendida y QR/carta pública apagados', async () => {
    const s = await t.as('admin', (ctx) => loadSettings(ctx))
    expect(s.modules).toEqual({ cashier: true, qrOrdering: false, publicMenu: false })
  })

  it('settings acepta modules parcial y conserva el resto', async () => {
    await setTestModules(t, { publicMenu: true })
    const s = await t.as('admin', (ctx) => loadSettings(ctx))
    expect(s.modules).toEqual({ cashier: true, qrOrdering: false, publicMenu: true })
    await setTestModules(t, { publicMenu: false })
  })

  it('assertModule responde 404 module_disabled con caja apagada', async () => {
    await t.as('admin', (ctx) => assertModule(ctx, 'cashier'))
    await setCashier(t, false)
    try {
      await expect(t.as('admin', (ctx) => assertModule(ctx, 'cashier'))).rejects.toMatchObject({ statusCode: 404, code: 'module_disabled' })
    } finally {
      await setCashier(t, true)
    }
  })

  it('caja, fiscal, cuenta y fiscal por orden declaran el módulo en el handler', () => {
    const gated = [
      ...files(join(API, 'cashier')),
      ...files(join(API, 'fiscal')),
      join(API, 'orders/[id]/fiscal.get.ts'),
      join(API, 'orders/[id]/request-bill.post.ts'),
      join(API, 'orders/[id]/bill.get.ts'),
      join(API, 'dashboard/compare.get.ts'),
      join(API, 'dashboard/hourly.get.ts')
    ]
    expect(gated.length).toBeGreaterThan(12)
    for (const f of gated) expect(readFileSync(f, 'utf8'), relative(API, f)).toMatch(/\{ module: 'cashier'(,|\s*\})/)
  })

  it('el canal cashier se rechaza sin caja y el resto sigue', () => {
    expect(moduleDeniedChannels(['cashier', 'waiter'], { cashier: false })).toEqual(['cashier'])
    expect(moduleDeniedChannels(['cashier', 'waiter'], { cashier: true })).toEqual([])
  })

  it('surfacesFor muestra Demo solo si el tenant es el de demo', () => {
    expect(surfacesFor('admin', undefined, true).map((s) => s.to)).toContain('/demo')
    expect(surfacesFor('admin', undefined, false).map((s) => s.to)).not.toContain('/demo')
    expect(surfacesFor('admin').map((s) => s.to)).not.toContain('/demo')
  })

  it('surfacesFor oculta Caja con el módulo apagado', () => {
    expect(surfacesFor('admin', { cashier: false }).map((s) => s.to)).not.toContain('/caja')
    expect(surfacesFor('admin', { cashier: true }).map((s) => s.to)).toContain('/caja')
    expect(surfacesFor('admin').map((s) => s.to)).toContain('/caja')
  })

  it('dashboard: sin caja omite las claves monetarias y deja lo operativo', async () => {
    await t.as('cajero', (ctx) => openSession(ctx, 0))
    const id = await tableOrder(t, '1')
    await t.as('cajero', (ctx) => chargeOrder(ctx, id, { split: { kind: 'full' }, tenders: [{ method: 'efectivo', amount: 8000, received: 8000 }] }))
    const on = await t.as('admin', (ctx) => dashboardToday(ctx))
    expect(on).toHaveProperty('sales')
    expect(on).toHaveProperty('byMethod')
    await setCashier(t, false)
    try {
      const off = (await t.as('admin', (ctx) => dashboardToday(ctx))) as Record<string, unknown>
      for (const k of ['sales', 'avgTicket', 'tipsTotal', 'byMethod', 'byHour', 'byChannel']) expect(off, k).not.toHaveProperty(k)
      expect(off.comps).not.toHaveProperty('value')
      expect(off.live).not.toHaveProperty('openAmount')
      expect((off.topProducts as Record<string, unknown>[])[0]).not.toHaveProperty('sales')
      expect(off).toHaveProperty('orders')
      expect(off).toHaveProperty('kitchen')
      expect(off.orders).toBe(1)
      expect((off.topProducts as { qty: number }[])[0]!.qty).toBe(1)
    } finally {
      await setCashier(t, true)
    }
  })

  it('closeOrderManually: con caja encendida es 409', async () => {
    const id = await tableOrder(t, '2')
    await expect(t.as('mesera', (ctx) => closeOrderManually(ctx, id))).rejects.toMatchObject({ statusCode: 409, code: 'cashier_enabled' })
  })

  it('closeOrderManually: cierra, libera la mesa unida y falla con drafts o con pagos', async () => {
    await setCashier(t, false)
    try {
      // Borradores sin enviar
      const draft = await tableOrder(t, '3', { send: false })
      await expect(t.as('mesera', (ctx) => closeOrderManually(ctx, draft))).rejects.toMatchObject({ code: 'order_has_drafts' })
      await t.as('mesera', (ctx) => sendOrder(ctx, draft))

      // Cierre exitoso: la orden queda cerrada y emite order.closed sin documento fiscal
      const { diningTables, orders, fiscalDocuments } = await import('../server/db/schema')
      const { eq } = await import('drizzle-orm')
      await t.as('mesera', (ctx) => ctx.tx.update(diningTables).set({ parentTableId: t.table('3') }).where(eq(diningTables.id, t.table('4'))))
      const r = await t.as('mesera', (ctx) => closeOrderManually(ctx, draft))
      expect(r).toEqual({ closed: true })
      const [row] = await t.as('mesera', (ctx) => ctx.tx.select().from(orders).where(eq(orders.id, draft)))
      expect(row!.status).toBe('closed')
      expect(row!.closedAt).not.toBeNull()
      const [child] = await t.as('mesera', (ctx) => ctx.tx.select().from(diningTables).where(eq(diningTables.id, t.table('4'))))
      expect(child!.parentTableId).toBeNull()
      expect(await t.as('mesera', (ctx) => ctx.tx.select().from(fiscalDocuments).where(eq(fiscalDocuments.orderId, draft)))).toHaveLength(0)
      await expect(t.as('mesera', (ctx) => closeOrderManually(ctx, draft))).rejects.toMatchObject({ code: 'order_not_open' })

      // Con pagos
      await setCashier(t, true)
      const paid = await tableOrder(t, '5')
      await t.as('cajero', (ctx) => chargeOrder(ctx, paid, { split: { kind: 'equal', parts: 2 }, tenders: [{ method: 'efectivo', amount: 4000, received: 4000 }] }))
      await setCashier(t, false)
      await expect(t.as('mesera', (ctx) => closeOrderManually(ctx, paid))).rejects.toMatchObject({ code: 'order_has_payments' })
    } finally {
      await setCashier(t, true)
    }
  })

  it('la ruta de cierre a mano declara roles mesero y admin, sin cocina', () => {
    const src = readFileSync(join(API, 'orders/[id]/close.post.ts'), 'utf8')
    expect(src).toMatch(/defineStaffHandler\(\['mesero', 'admin'\]/)
  })

  it('el admin del tenant no puede cambiar los módulos: el PATCH de ajustes los rechaza', () => {
    const src = readFileSync(join(API, 'admin/settings.patch.ts'), 'utf8')
    // El esquema no acepta `modules` y el handler responde 403 si vienen en el cuerpo
    expect(src).not.toMatch(/^\s*modules:\s*z\./m)
    expect(src).toMatch(/'modules' in raw/)
    expect(src).toMatch(/403, 'modules_platform_only'/)
  })
})
