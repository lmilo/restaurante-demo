import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, useDb } from '../server/db/client'
import { withTenant } from '../server/db/tenant'
import { resolveDeviceTenant } from '../server/domain/auth'
import { decideAuthTenant, deviceCookieName, deviceTokenFor, tenantIdOfDeviceCookie } from '../server/domain/deviceTenant'
import { revokeDevice } from '../server/domain/devices'
import { assertSessionCurrent } from '../server/domain/session'
import { createTenant, enrollTestDevice, type TestTenant } from './helpers'

/**
 * Un navegador puede estar autorizado en varios restaurantes: una cookie `device_<tenantId>` por tenant
 * (server/utils/deviceCookie.ts). La decisión de tenant es pura (`decideAuthTenant`) y la pieza de BD que
 * valida cada token es `app_resolve_device`; el comportamiento HTTP lo cubre `pnpm smoke`.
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

describe('un navegador, varios restaurantes: decisión del tenant y cookies por tenant', () => {
  const DEMO = { tenantId: '00000000-0000-4000-8000-00000000000a', slug: 'demo' }
  const SIMPLE = { tenantId: '00000000-0000-4000-8000-00000000000b', slug: 'demo-simple' }
  const base = { defaultSlug: 'demo' }

  it('con dispositivo en demo y en demo-simple, ?tenant= elige cada uno', () => {
    const valid = [DEMO, SIMPLE]
    expect(decideAuthTenant({ ...base, valid, explicit: 'demo-simple', last: 'demo' })).toEqual({ kind: 'use', slug: 'demo-simple' })
    expect(decideAuthTenant({ ...base, valid, explicit: 'demo', last: 'demo-simple' })).toEqual({ kind: 'use', slug: 'demo' })
  })

  it('solo dispositivo de demo + ?tenant=demo-simple pide autorizar demo-simple y no cae en demo', () => {
    expect(decideAuthTenant({ ...base, valid: [DEMO], explicit: 'demo-simple', last: 'demo' })).toEqual({ kind: 'enroll', slug: 'demo-simple' })
    expect(decideAuthTenant({ ...base, valid: [], explicit: 'demo-simple' })).toEqual({ kind: 'enroll', slug: 'demo-simple' })
  })

  it('sin ?tenant=: último usado, luego el único válido, luego el de por defecto', () => {
    expect(decideAuthTenant({ ...base, valid: [DEMO, SIMPLE], last: 'demo-simple' })).toEqual({ kind: 'use', slug: 'demo-simple' })
    expect(decideAuthTenant({ ...base, valid: [SIMPLE], last: 'demo' })).toEqual({ kind: 'use', slug: 'demo-simple' })
    expect(decideAuthTenant({ ...base, valid: [SIMPLE] })).toEqual({ kind: 'use', slug: 'demo-simple' })
    expect(decideAuthTenant({ ...base, valid: [DEMO, SIMPLE] })).toEqual({ kind: 'use', slug: 'demo' })
    expect(decideAuthTenant({ ...base, valid: [] })).toEqual({ kind: 'enroll', slug: 'demo' })
  })

  it('el nombre de la cookie lleva el tenant; device_tenant y basura no cuentan como cookie de dispositivo', () => {
    expect(deviceCookieName(DEMO.tenantId)).toBe(`device_${DEMO.tenantId}`)
    expect(tenantIdOfDeviceCookie(deviceCookieName(DEMO.tenantId))).toBe(DEMO.tenantId)
    expect(tenantIdOfDeviceCookie('device_tenant')).toBeNull()
    expect(tenantIdOfDeviceCookie('device')).toBeNull()
    expect(tenantIdOfDeviceCookie('device_xyz')).toBeNull()
  })

  it('la cookie vieja única sigue sirviendo, pero la de otro tenant nunca', () => {
    expect(deviceTokenFor(DEMO.tenantId, { device: 'viejo' })).toBe('viejo')
    expect(deviceTokenFor(DEMO.tenantId, { [deviceCookieName(DEMO.tenantId)]: 'nuevo', device: 'viejo' })).toBe('nuevo')
    expect(deviceTokenFor(DEMO.tenantId, { [deviceCookieName(SIMPLE.tenantId)]: 'del-otro' })).toBeNull()
  })

  describe('con BD', () => {
    let a: TestTenant
    let b: TestTenant
    beforeAll(async () => {
      a = await createTenant('mc-a')
      b = await createTenant('mc-b')
    })
    afterAll(() => closeDb())

    it('cada token resuelve a su tenant (la cookie vieja única se migra a ese tenant)', async () => {
      const devA = await enrollTestDevice(a.id)
      const devB = await enrollTestDevice(b.id)
      expect(await resolveDeviceTenant(devA.hash)).toMatchObject({ tenantId: a.id })
      expect(await resolveDeviceTenant(devB.hash)).toMatchObject({ tenantId: b.id })
    })

    it('una sesión de A no pasa RLS a B con la cookie de dispositivo de B', async () => {
      const devA = await enrollTestDevice(a.id)
      const devB = await enrollTestDevice(b.id)
      const sessionId = crypto.randomUUID()
      const { loginWithPin } = await import('../server/domain/auth')
      await loginWithPin({ tenantId: a.id, userId: a.users.mesera, pin: '3333', ip: 'ip-mc', deviceId: devA.id, sessionId })
      const claims = (hash: string | null) => ({ userId: a.users.mesera, role: 'mesero' as const, sessionVersion: 1, frame: false, deviceId: devA.id, sid: sessionId, deviceHash: hash })
      const check = (hash: string | null, tenantId = a.id) => withTenant(tenantId, ({ tx }) => assertSessionCurrent(tx, claims(hash)))
      // El servidor arma deviceHash con la cookie del tenant DE LA SESIÓN: con solo la de B no hay token
      const cookies = { [deviceCookieName(b.id)]: devB.token }
      expect(deviceTokenFor(a.id, cookies)).toBeNull()
      await expect(check(null)).rejects.toMatchObject({ code: 'session_revoked' })
      // Aunque alguien forzara el hash de B contra A, no coincide con el aparato de la sesión
      await expect(check(devB.hash)).rejects.toMatchObject({ code: 'session_revoked' })
      // Y sembrar la sesión de A en el contexto de B no encuentra ni usuario ni aparato (RLS)
      await expect(check(devA.hash, b.id)).rejects.toMatchObject({ code: 'session_revoked' })
      // Con su propia cookie, la sesión de A sí vale
      await expect(check(devA.hash)).resolves.toBeUndefined()
    })
  })
})
