import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { diningTables } from '../server/db/schema'
import { assertWritable, loadAccountStatus } from '../server/domain/accountStatus'
import { chargeOrder, openSession } from '../server/domain/cashier'
import { addItems, createOrder, requestBill, sendOrder, voidOrder } from '../server/domain/orders'
import { publicMenuBySlug } from '../server/domain/publicMenu'
import { qrOrderInput, submitQrOrder } from '../server/domain/qrOrders'
import { openTable } from '../server/domain/tables'
import { createTenant, setTestModules, setTestStatus, type TestTenant } from './helpers'

const API = join(import.meta.dirname, '..', 'server', 'api')
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]))

/**
 * Lista blanca de escrituras que siguen vivas con la cuenta pausada: solo lo que cierra lo ya abierto.
 * Ampliarla es una decisión comercial: hay que tocar este arreglo a propósito.
 */
const WHILE_SUSPENDED = [
  'cashier/orders/[id]/charges.post.ts',
  'cashier/orders/[id]/close.post.ts',
  'cashier/session/close.post.ts',
  'cashier/session/movements.post.ts',
  'kitchen/tickets/[batchId]/pickup.post.ts',
  'orders/[id]/close.post.ts',
  'orders/[id]/items/[itemId]/void.post.ts',
  'orders/[id]/pickup.post.ts',
  'orders/[id]/request-bill.post.ts',
  'orders/[id]/unpickup.post.ts',
  'orders/[id]/void.post.ts'
]

// Configurar el bar (carta, usuarios, mesas, categorías, marca) no vende nada: el admin sigue pudiendo con la cuenta pausada (PV-H15)
const ADMIN_CONFIG = files(join(API, 'admin'))
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.get.ts'))
  .map((f) => relative(API, f))

describe('estado de la cuenta: lista blanca de escrituras', () => {
  it('exactamente estos handlers declaran whileSuspended: true; el resto nace bloqueado', () => {
    const found = files(API)
      .filter((f) => f.endsWith('.ts') && /whileSuspended:\s*true/.test(readFileSync(f, 'utf8')))
      .map((f) => relative(API, f))
      .sort()
    expect(found).toEqual([...WHILE_SUSPENDED, ...ADMIN_CONFIG].sort())
  })

  it('whileSuspended solo se declara en escrituras, nunca en GET ni en la API de plataforma', () => {
    for (const rel of [...WHILE_SUSPENDED, ...ADMIN_CONFIG]) {
      expect(rel.endsWith('.get.ts'), rel).toBe(false)
      expect(rel.startsWith('platform/'), rel).toBe(false)
    }
  })

  it('defineStaffHandler llama assertWritable en toda escritura; la carta del QR y el pedido también lo exigen', () => {
    const api = readFileSync(join(import.meta.dirname, '..', 'server', 'utils', 'api.ts'), 'utf8')
    expect(api).toMatch(/!readOnly\(event\.method\)\)\s*await assertWritable\(ctx, \{ whileSuspended: opts\.whileSuspended \}\)/)
    expect(readFileSync(join(API, 'public/menu/[qrToken].get.ts'), 'utf8')).toContain('assertWritable')
    expect(readFileSync(join(import.meta.dirname, '..', 'server', 'domain', 'qrOrders.ts'), 'utf8')).toContain('assertWritable')
  })
})

describe('estado de la cuenta: efecto en la app del bar', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('acct')
    await setTestModules(t, { qrOrdering: true, publicMenu: true })
  })
  afterAll(() => closeDb())

  const status = () => t.as('admin', (ctx) => loadAccountStatus(ctx))
  const tokenOf = (label: string) =>
    t.as('admin', async ({ tx }) => (await tx.select({ q: diningTables.qrToken }).from(diningTables).where(eq(diningTables.id, t.table(label))))[0]!.q)
  const qr = async (label: string) =>
    submitQrOrder({
      token: await tokenOf(label),
      ip: `ip-${randomUUID()}`,
      order: qrOrderInput.parse({ items: [{ productId: t.product('CAL-TIN'), qty: 1 }], idempotencyKey: randomUUID() })
    })
  const sentOrder = async (label: string) => {
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table(label) }))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('JUG-LIM'), qty: 1 }]))
    await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    return o.id
  }

  it('active: el estado por defecto y todo funciona', async () => {
    expect(await status()).toBe('active')
    await t.as('admin', (ctx) => assertWritable(ctx))
    expect((await qr('1')).opened).toBe(true)
    expect((await publicMenuBySlug(t.slug, false)).categories.length).toBeGreaterThan(0)
  })

  it('past_due: no restringe nada', async () => {
    await setTestStatus(t, 'past_due')
    try {
      expect(await status()).toBe('past_due')
      await t.as('admin', (ctx) => assertWritable(ctx))
      expect((await qr('2')).opened).toBe(true)
      await publicMenuBySlug(t.slug, false)
      await sentOrder('3')
    } finally {
      await setTestStatus(t, 'active')
    }
  })

  it('suspended: assertWritable bloquea con 423, salvo la lista blanca; cerrar lo abierto sigue funcionando', async () => {
    const open = await sentOrder('4')
    await t.as('cajero', (ctx) => openSession(ctx, 0))
    await setTestStatus(t, 'suspended')
    try {
      expect(await status()).toBe('suspended')
      await expect(t.as('mesera', (ctx) => assertWritable(ctx))).rejects.toMatchObject({
        statusCode: 423,
        code: 'tenant_suspended',
        message: 'Tu cuenta está pausada: por ahora no se pueden crear pedidos nuevos. Puedes cobrar y cerrar lo que ya estaba abierto.'
      })
      await t.as('mesera', (ctx) => assertWritable(ctx, { whileSuspended: true }))

      // Cerrar lo que estaba abierto sigue funcionando
      await t.as('mesera', (ctx) => requestBill(ctx, open))
      await t.as('cajero', (ctx) =>
        chargeOrder(ctx, open, { split: { kind: 'full' }, tenders: [{ method: 'efectivo', amount: 8000, received: 8000 }] })
      )
    } finally {
      await setTestStatus(t, 'active')
    }
  })

  it('suspended: el pedido por QR responde 423 con el mensaje para el cliente y no crea orden', async () => {
    await setTestStatus(t, 'suspended')
    try {
      await expect(qr('6')).rejects.toMatchObject({
        statusCode: 423,
        code: 'tenant_suspended',
        message: 'Este bar no está recibiendo pedidos por QR en este momento.'
      })
    } finally {
      await setTestStatus(t, 'active')
    }
    expect((await qr('6')).opened).toBe(true)
  })

  it('suspended: la carta pública responde 423; con la carta apagada sigue el 404 genérico', async () => {
    await setTestStatus(t, 'suspended')
    try {
      await expect(publicMenuBySlug(t.slug, false)).rejects.toMatchObject({
        statusCode: 423,
        code: 'tenant_suspended',
        message: 'Esta carta no está disponible por ahora.'
      })
      await setTestModules(t, { publicMenu: false })
      await expect(publicMenuBySlug(t.slug, false)).rejects.toMatchObject({ statusCode: 404 })
    } finally {
      await setTestModules(t, { publicMenu: true })
      await setTestStatus(t, 'active')
    }
  })

  it('suspended: cobrar, cerrar y anular una cuenta abierta antes de pausar funciona', async () => {
    const toClose = await sentOrder('7')
    const toVoid = await sentOrder('8')
    await setTestStatus(t, 'suspended')
    try {
      await t.as('cajero', (ctx) =>
        chargeOrder(ctx, toClose, { split: { kind: 'full' }, tenders: [{ method: 'efectivo', amount: 8000, received: 8000 }] })
      )
      await t.as('admin', (ctx) => voidOrder(ctx, toVoid, 'Prueba de cuenta pausada'))
    } finally {
      await setTestStatus(t, 'active')
    }
  })

  it('volver a active restablece todo', async () => {
    await setTestStatus(t, 'suspended')
    await setTestStatus(t, 'active')
    await t.as('mesera', (ctx) => assertWritable(ctx))
    expect((await qr('9')).opened).toBe(true)
    await publicMenuBySlug(t.slug, false)
    const o = await t.as('mesera', (ctx) => openTable(ctx, t.table('10'), {}))
    expect(o.id).toBeTruthy()
  })
})
