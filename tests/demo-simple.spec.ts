import { count } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { orderEvents, orders } from '../server/db/schema'
import { stableId } from '../server/db/seed'
import { SIMPLE_TENANT_ID, SIMPLE_TENANT_SLUG, seedSimpleDemo } from '../server/db/seed-simple'
import { withTenant } from '../server/db/tenant'
import { listStaff } from '../server/domain/auth'
import { findActiveDevice } from '../server/domain/devices'
import { addItems, createOrder, sendOrder } from '../server/domain/orders'
import { enrollTestDevice } from './helpers'

describe('reinicio de demo-simple (pnpm db:seed)', () => {
  afterAll(() => closeDb())

  it('borra pedidos y eventos, conserva dispositivos y deja los mismos ids', async () => {
    await seedSimpleDemo()
    const dev = await enrollTestDevice(SIMPLE_TENANT_ID, 'Tablet del presentador')
    const admin = (await listStaff(SIMPLE_TENANT_ID)).find((u) => u.role === 'admin')!.id
    await withTenant(SIMPLE_TENANT_ID, async (ctx) => {
      const o = await createOrder(ctx, { channel: 'mesa', tableId: stableId(`${SIMPLE_TENANT_SLUG}:table:1`) })
      await addItems(ctx, o.id, [{ productId: stableId(`${SIMPLE_TENANT_SLUG}:product:0`), qty: 2 }])
      await sendOrder(ctx, o.id)
    }, { actorId: admin })
    const rows = () => withTenant(SIMPLE_TENANT_ID, async ({ tx }) => ({ o: (await tx.select({ n: count() }).from(orders))[0]!.n, e: (await tx.select({ n: count() }).from(orderEvents))[0]!.n }))
    expect((await rows()).o).toBe(1)
    expect((await rows()).e).toBeGreaterThan(0)

    expect(await seedSimpleDemo()).toEqual({ created: false })

    expect(await rows()).toEqual({ o: 0, e: 0 })
    expect((await listStaff(SIMPLE_TENANT_ID)).find((u) => u.role === 'admin')!.id).toBe(admin)
    expect(await withTenant(SIMPLE_TENANT_ID, ({ tx }) => findActiveDevice(tx, dev.hash))).toMatchObject({ id: dev.id })
  })
})
