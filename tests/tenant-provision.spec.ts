import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { createTenant as provision } from '../server/db/provision'
import { categories, diningTables, products, stations } from '../server/db/schema'
import { withTenant } from '../server/db/tenant'
import { listStaff, loginWithPin, resolveTenantId } from '../server/domain/auth'
import { findActiveDevice } from '../server/domain/devices'
import { loadSettings } from '../server/domain/menu'
import { createTenant, enrollTestDevice } from './helpers'

const slug = () => `prov-${randomBytes(4).toString('hex')}`

describe('alta de tenants (pnpm tenant:create)', () => {
  it('crea tenant, estaciones, mesas con QR únicos y admin con PIN; sin carta', async () => {
    const s = slug()
    const { tenantId, tables } = await provision({
      slug: s, name: 'Bar de Prueba', stations: 'barra', cashier: false, qrOrdering: true, publicMenu: true, tables: 5, adminName: 'Laura', adminPin: '4321'
    })
    expect(tables).toBe(5)
    expect(await resolveTenantId(s)).toBe(tenantId)
    await withTenant(tenantId, async (ctx) => {
      const settings = await loadSettings(ctx)
      expect(settings.modules).toEqual({ cashier: false, qrOrdering: true, publicMenu: true })
      expect(settings.brand.tagline).toBeNull()
      const mesas = await ctx.tx.select().from(diningTables)
      expect(new Set(mesas.map((m) => m.qrToken)).size).toBe(5)
      expect((await ctx.tx.select().from(stations)).map((x) => x.name)).toEqual(['Barra'])
      expect(await ctx.tx.select().from(products)).toHaveLength(0)
      expect(await ctx.tx.select().from(categories)).toHaveLength(0)
    })
    const [admin] = await listStaff(tenantId)
    expect(admin).toMatchObject({ name: 'Laura', role: 'admin' })
    const dev = await enrollTestDevice(tenantId)
    await expect(loginWithPin({ tenantId, userId: admin!.id, pin: '4321', ip: 'ip-prov', deviceId: dev.id, sessionId: crypto.randomUUID() })).resolves.toMatchObject({ name: 'Laura' })
  })

  it('el dispositivo de un tenant no existe en otro: su lista de personal no se sirve', async () => {
    const a = await createTenant('a')
    const b = await createTenant('b')
    const dev = await enrollTestDevice(a.id)
    expect(await withTenant(a.id, ({ tx }) => findActiveDevice(tx, dev.hash))).toMatchObject({ id: dev.id })
    // staff.get llama requireDevice(tenant B) antes de listStaff: sin aparato vigente en B responde 403
    expect(await withTenant(b.id, ({ tx }) => findActiveDevice(tx, dev.hash))).toBeNull()
    const usersA = (await listStaff(a.id)).map((u) => u.id)
    const usersB = (await listStaff(b.id)).map((u) => u.id)
    expect(usersA.some((id) => usersB.includes(id))).toBe(false)
  })
})
