import { randomBytes } from 'node:crypto'
import { and, count, eq, isNotNull } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { cashSessions, diningTables, fiscalDocuments, orderItems, orders, payments, tenants, users } from '../server/db/schema'
import { DEMO_SETTINGS, demoUsers } from '../server/db/seed-data'
import { DEMO_TENANT_ID, seedDemo, seedTenant } from '../server/db/seed'
import { uuidv7, withTenant } from '../server/db/tenant'
import { qrActorId } from '../server/domain/qrOrders'
import { runScriptStep, SCRIPT_STEPS } from '../server/domain/demoScript'
import { getOrderView } from '../server/domain/orders'
import type { TenantModules } from '../shared/types'
import { layoutFor, scriptFor } from '../app/composables/demo/script'
import { createTenant, setTestModules } from './helpers'

const SIN_CAJA: TenantModules = { cashier: false, qrOrdering: true, publicMenu: true }
const TODO: TenantModules = { cashier: true, qrOrdering: true, publicMenu: true }

async function seedWithHistory(modules: TenantModules) {
  const id = uuidv7()
  await withTenant(id, (ctx) => seedTenant(ctx, { slug: `hist-${randomBytes(4).toString('hex')}`, history: true, modules }))
  return id
}

describe('plan de la demo en la semilla', () => {
  afterAll(() => closeDb())

  it('la demo trae el plan completo: comandas, caja, carta pública y pedido por QR', () => {
    expect(DEMO_SETTINGS.modules).toEqual(TODO)
  })

  it('sin caja, Julián pasa a mesero con el mismo PIN y no queda ningún cajero', () => {
    const sin = demoUsers(false)
    expect(sin.some((u) => u.role === 'cajero')).toBe(false)
    expect(sin.find((u) => u.name === 'Julián')).toMatchObject({ role: 'mesero', pin: '2222' })
    expect(demoUsers(true).find((u) => u.role === 'cajero')).toMatchObject({ pin: '2222' })
  })

  it('el reinicio de la demo no reescribe el plan que el proveedor le dejó', async () => {
    await seedDemo({ history: false })
    await setTestModules({ id: DEMO_TENANT_ID }, { cashier: false, qrOrdering: false })
    try {
      await seedDemo({ history: false })
      const [t] = await withTenant(DEMO_TENANT_ID, ({ tx }) => tx.select({ modules: tenants.modules }).from(tenants).where(eq(tenants.id, DEMO_TENANT_ID)))
      expect(t!.modules).toMatchObject({ cashier: false, qrOrdering: false })
      // Sin caja el equipo no trae cajero
      const roles = await withTenant(DEMO_TENANT_ID, ({ tx }) => tx.select({ role: users.role }).from(users))
      expect(roles.some((r) => r.role === 'cajero')).toBe(false)
    } finally {
      await setTestModules({ id: DEMO_TENANT_ID }, TODO)
    }
    await seedDemo({ history: false })
    const [t] = await withTenant(DEMO_TENANT_ID, ({ tx }) => tx.select({ modules: tenants.modules }).from(tenants).where(eq(tenants.id, DEMO_TENANT_ID)))
    expect(t!.modules).toEqual(TODO)
  })

  it('historia sin caja: cuentas cerradas sin pagos, turnos ni documentos, y con pedidos por QR', async () => {
    const id = await seedWithHistory(SIN_CAJA)
    await withTenant(id, async ({ tx }) => {
      const n = async (t: typeof payments | typeof cashSessions | typeof fiscalDocuments) => (await tx.select({ n: count() }).from(t))[0]!.n
      expect(await n(payments)).toBe(0)
      expect(await n(cashSessions)).toBe(0)
      expect(await n(fiscalDocuments)).toBe(0)

      const all = await tx.select().from(orders)
      expect(all.filter((o) => o.status === 'closed').length).toBeGreaterThan(100)
      expect(all.some((o) => o.billRequestedAt !== null)).toBe(false)
      expect((await tx.select({ n: count() }).from(users).where(eq(users.role, 'cajero')))[0]!.n).toBe(0)

      // QR: parte de las mesas, firmadas por el usuario sistema y sin puesto asignado
      const qr = all.filter((o) => o.channel === 'qr')
      expect(qr.length).toBeGreaterThan(20)
      expect(qr.every((o) => o.tableId !== null && o.openedBy === qrActorId(id))).toBe(true)
      const qrItems = await tx.select().from(orderItems).where(eq(orderItems.createdBy, qrActorId(id)))
      expect(qrItems.length).toBeGreaterThan(0)
      expect(qrItems.every((i) => i.seat === null && i.compReason === null)).toBe(true)

      // Hoy: las mesas 3 y 4 quedan libres para el smoke y el guion
      const open = await tx
        .select({ label: diningTables.label })
        .from(orders)
        .innerJoin(diningTables, eq(diningTables.id, orders.tableId))
        .where(and(eq(orders.status, 'open'), isNotNull(orders.tableId)))
      expect(open.some((o) => o.label === '3' || o.label === '4')).toBe(false)
    })
  })

  it('con caja el historial sigue trayendo pagos, turnos y documentos, y ningún pedido QR', async () => {
    const id = await seedWithHistory({ cashier: true, qrOrdering: false, publicMenu: false })
    await withTenant(id, async ({ tx }) => {
      expect((await tx.select({ n: count() }).from(payments))[0]!.n).toBeGreaterThan(100)
      expect((await tx.select({ n: count() }).from(cashSessions))[0]!.n).toBeGreaterThan(20)
      expect((await tx.select({ n: count() }).from(fiscalDocuments))[0]!.n).toBeGreaterThan(100)
      expect((await tx.select({ n: count() }).from(orders).where(eq(orders.channel, 'qr')))[0]!.n).toBe(0)
    })
  })
})

describe('guion de /demo según los módulos', () => {
  afterAll(() => closeDb())

  it('sin caja no hay marco ni pestaña de caja, y los atajos se renumeran', () => {
    const l = layoutFor(false)
    expect(l.frameIds).not.toContain('caja')
    expect(l.centers.map((c) => c.id)).toEqual(['cocina', 'dashboard', 'admin'])
    expect(l.focusItems.map((f) => f.id)).toEqual(['mesera', 'cocina', 'cliente', 'dashboard'])
    expect(layoutFor(true).frameIds).toContain('caja')
  })

  it('el guion sin caja no cobra: pide por QR, cierra la mesa a mano y termina en el dashboard', () => {
    const keys = scriptFor(SIN_CAJA).map((s) => s.key)
    expect(keys).toEqual(['pedido', 'barra', 'cortesia', 'agotado', 'qr', 'pedido-qr', 'recoger-parcial', 'recoger-todo', 'cierre', 'dashboard'])
    expect(scriptFor(SIN_CAJA).some((s) => s.frame === 'caja' || s.center === 'caja')).toBe(false)
    const conCaja = scriptFor({ cashier: true, qrOrdering: false }).map((s) => s.key)
    expect(conCaja).toEqual(['pedido', 'barra', 'cortesia', 'agotado', 'qr', 'recoger-parcial', 'recoger-todo', 'cuenta', 'cobro', 'documento', 'dashboard'])
  })

  it('recorre el guion sin caja: el cliente pide por QR y la mesera cierra sin pagos', async () => {
    const t = await createTenant('guion-sin-caja')
    await setTestModules(t, { cashier: false, qrOrdering: true })
    const results: Record<string, Record<string, unknown>> = {}
    for (const s of SCRIPT_STEPS) results[s.key] = await t.as(s.actor === 'mesero' ? 'mesera' : 'admin', (ctx) => runScriptStep(ctx, s.key))

    expect(results.cuenta).toMatchObject({ skipped: true })
    expect(results.cobro).toMatchObject({ skipped: true })
    expect(results.documento).toMatchObject({ skipped: true })
    const orderId = results.pedido!.orderId as string
    const order = await t.as('admin', (ctx) => getOrderView(ctx, orderId))
    expect(order.status).toBe('closed')
    expect(order.payments).toHaveLength(0)
    expect(order.items.filter((i) => i.name === 'Limonada natural' && i.status === 'picked_up')).toHaveLength(1)
    expect(order.items.some((i) => i.name === 'Nachos' && i.status === 'picked_up')).toBe(true)
    // Repetir el pedido QR o el cierre no duplica nada
    expect(await t.as('admin', (ctx) => runScriptStep(ctx, 'cierre'))).toMatchObject({ skipped: true })
  })

  it('con QR apagado el paso del cliente se salta', async () => {
    const t = await createTenant('guion-sin-qr')
    await t.as('mesera', (ctx) => runScriptStep(ctx, 'pedido'))
    expect(await t.as('admin', (ctx) => runScriptStep(ctx, 'pedido-qr'))).toMatchObject({ skipped: true })
  })
})
