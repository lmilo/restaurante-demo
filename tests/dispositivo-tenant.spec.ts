import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, useDb } from '../server/db/client'
import { withTenant } from '../server/db/tenant'
import { resolveDeviceTenant } from '../server/domain/auth'
import { revokeDevice } from '../server/domain/devices'
import { createTenant, enrollTestDevice, type TestTenant } from './helpers'

/**
 * Orden de resolución del tenant antes del login (server/utils/deviceCookie.ts, resolveAuthTenant):
 * token del aparato -> ?tenant= -> cookie device_tenant -> default. Aquí se prueba la pieza de BD que
 * lo hace posible; el comportamiento HTTP (cookie sin device_tenant, ?tenant= ignorado) lo cubre `pnpm smoke`.
 */
describe('app_resolve_device: tenant de un aparato por el hash de su token', () => {
  let a: TestTenant
  let b: TestTenant
  beforeAll(async () => {
    a = await createTenant('dt-a')
    b = await createTenant('dt-b')
  })
  afterAll(() => closeDb())

  it('un aparato sin ninguna cookie de tenant se resuelve a SU restaurante, no al de otro', async () => {
    const devA = await enrollTestDevice(a.id, 'Tablet A')
    const devB = await enrollTestDevice(b.id, 'Tablet B')
    expect(await resolveDeviceTenant(devA.hash)).toEqual({ tenantId: a.id, slug: a.slug })
    expect(await resolveDeviceTenant(devB.hash)).toEqual({ tenantId: b.id, slug: b.slug })
  })

  it('el token manda sobre cualquier pista: si el hash es de A, un ?tenant= de B no cambia el resultado', async () => {
    const devA = await enrollTestDevice(a.id)
    // La resolución no recibe el slug pedido: es imposible que una pista ajena la contradiga
    expect((await resolveDeviceTenant(devA.hash))!.tenantId).not.toBe(b.id)
  })

  it('un hash desconocido o un aparato revocado no resuelve nada', async () => {
    expect(await resolveDeviceTenant('0'.repeat(64))).toBeNull()
    const admin = await enrollTestDevice(a.id, 'Admin')
    const victim = await enrollTestDevice(a.id, 'Se va')
    await withTenant(a.id, ({ tx }) => revokeDevice(tx, victim.id, admin.id))
    expect(await resolveDeviceTenant(victim.hash)).toBeNull()
  })

  it('solo el rol de la app puede ejecutarla (no PUBLIC)', async () => {
    const rows = await useDb().execute<{ ok: boolean }>(sql`select has_function_privilege('public', 'app_resolve_device(text)', 'execute') as ok`)
    expect(rows[0]!.ok).toBe(false)
    const app = await useDb().execute<{ ok: boolean }>(sql`select has_function_privilege('restaurante_app', 'app_resolve_device(text)', 'execute') as ok`)
    expect(app[0]!.ok).toBe(true)
  })
})
