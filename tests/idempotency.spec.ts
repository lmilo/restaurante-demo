import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { orderEvents, orderItems } from '../server/db/schema'
import { DomainError } from '../server/domain/errors'
import { withIdempotency } from '../server/domain/idempotency'
import { addItems, createOrder, sendOrder } from '../server/domain/orders'
import { createTenant, type TestTenant } from './helpers'

describe('idempotencia del envío a cocina', () => {
  let t: TestTenant
  beforeAll(async () => {
    t = await createTenant('idem')
  })
  afterAll(() => closeDb())

  async function orderWithItems() {
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table(String(Math.ceil(Math.random() * 10))) }).catch(() => createOrder(ctx, { channel: 'llevar' })))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('JUG-LIM'), qty: 2 }, { productId: t.product('PIC-PAS'), qty: 1 }]))
    return o.id
  }
  const send = (orderId: string, key: string, body: unknown = {}) =>
    t.as('mesera', (ctx) => withIdempotency(ctx, key, `send:${orderId}`, body, () => sendOrder(ctx, orderId)))
  const countSent = (orderId: string) =>
    t.as('admin', async ({ tx }) => (await tx.select().from(orderItems).where(and(eq(orderItems.orderId, orderId), eq(orderItems.status, 'sent')))).length)
  const countEvents = (orderId: string) =>
    t.as('admin', async ({ tx }) => (await tx.select().from(orderEvents).where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.type, 'order.sent')))).length)

  it('reenviar con la misma clave devuelve la misma respuesta y no duplica', async () => {
    const id = await orderWithItems()
    const a = await send(id, 'clave-1')
    const b = await send(id, 'clave-1')
    expect(a.replayed).toBe(false)
    expect(b.replayed).toBe(true)
    expect(b.result).toEqual(a.result)
    expect(await countSent(id)).toBe(2)
    expect(await countEvents(id)).toBe(1)
  })

  it('dos envíos concurrentes con la misma clave: uno ejecuta y el otro recibe la respuesta guardada', async () => {
    const id = await orderWithItems()
    const [a, b] = await Promise.all([send(id, 'clave-2'), send(id, 'clave-2')])
    expect([a.replayed, b.replayed].sort()).toEqual([false, true])
    expect(a.result.sent).toEqual(b.result.sent)
    expect(await countEvents(id)).toBe(1)
  })

  it('la misma clave con otro cuerpo se rechaza con 422', async () => {
    const id = await orderWithItems()
    await send(id, 'clave-3', { a: 1 })
    await expect(send(id, 'clave-3', { a: 2 })).rejects.toMatchObject({ statusCode: 422, code: 'idempotency_key_reused' })
    await expect(send(id, 'clave-3', { a: 2 })).rejects.toBeInstanceOf(DomainError)
  })

  it('si la operación falla, la clave queda libre para reintentar', async () => {
    const id = await orderWithItems()
    await expect(
      t.as('mesera', (ctx) => withIdempotency(ctx, 'clave-4', `send:${id}`, {}, async () => { await sendOrder(ctx, id); throw new Error('corte') }))
    ).rejects.toThrow('corte')
    expect(await countSent(id)).toBe(0)
    const ok = await send(id, 'clave-4')
    expect(ok.replayed).toBe(false)
    expect(await countSent(id)).toBe(2)
  })
})
