import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { getTickets } from '../server/domain/kitchen'
import { getMenu } from '../server/domain/menu'
import { getOrderView } from '../server/domain/orders'
import { openSession } from '../server/domain/cashier'
import { runScriptStep, SCRIPT_STEPS } from '../server/domain/demoScript'
import { signFrameToken, verifyFrameToken } from '../server/utils/demoFrame'
import { createTenant, type TestTenant } from './helpers'

describe('token de sesión por marco (/demo)', () => {
  const user = { id: 'u1', tenantId: 't1', name: 'Camila', role: 'mesero' as const }
  const secret = 'secreto-de-prueba-de-al-menos-32-caracteres'

  it('ida y vuelta con el mismo secreto', () => {
    expect(verifyFrameToken(signFrameToken(user, secret), secret)).toEqual(user)
  })

  it('rechaza otro secreto, un payload alterado y un token vencido', () => {
    const t = signFrameToken(user, secret)
    expect(verifyFrameToken(t, 'otro-secreto-cualquiera-de-32-caracteres')).toBeNull()
    const [data, mac] = t.split('.')
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(data!, 'base64url').toString()), r: 'admin' })).toString('base64url')
    expect(verifyFrameToken(`${forged}.${mac}`, secret)).toBeNull()
    expect(verifyFrameToken(signFrameToken(user, secret, Date.now() - 13 * 3600_000), secret)).toBeNull()
    expect(verifyFrameToken('basura', secret)).toBeNull()
  })
})

describe('guion del modo presentación', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('guion')
    await t.as('cajero', (ctx) => openSession(ctx, 100_000))
  })
  afterAll(() => closeDb())

  it('recorre los 9 pasos con el rol de cada uno y es idempotente', async () => {
    const actor = (a: (typeof SCRIPT_STEPS)[number]['actor']) => (a === 'cajero' ? 'cajero' : a === 'mesero' ? 'mesera' : 'admin')
    const results: Record<string, Record<string, unknown>> = {}
    for (const s of SCRIPT_STEPS) results[s.key] = await t.as(actor(s.actor), (ctx) => runScriptStep(ctx, s.key))

    const orderId = results.pedido!.orderId as string
    const order = await t.as('admin', (ctx) => getOrderView(ctx, orderId))
    expect(order.status).toBe('closed')
    expect(order.payments.map((p) => p.method).sort()).toEqual(['efectivo', 'nequi'])
    expect(order.payments.some((p) => p.tipAmount > 0)).toBe(true)
    expect(order.items.some((i) => i.allergy?.note === 'Maní')).toBe(true)
    expect(results.documento!.fiscalNumber).toBeTruthy()

    const menu = await t.as('admin', (ctx) => getMenu(ctx, { publicView: true }))
    const gringa = menu.categories.flatMap((c) => c.products).find((p) => p.name === 'Gringa al pastor')!
    expect(gringa.available).toBe(false)
    expect((await t.as('cocina', (ctx) => getTickets(ctx))).tickets).toHaveLength(0)

    // Repetir no duplica: el pedido y el cobro se saltan
    expect(await t.as('admin', (ctx) => runScriptStep(ctx, 'cobro'))).toMatchObject({ skipped: true })
  })
})
