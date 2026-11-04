import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { deviceEnrollCodes, devices } from '../server/db/schema'
import { DEMO_TENANT_ID, seedDemo, stableId } from '../server/db/seed'
import { DEMO_TENANT_SLUG } from '../server/db/seed-data'
import { uuidv7, withTenant } from '../server/db/tenant'
import { unlockUser } from '../server/domain/auth'
import {
  createEnrollCode,
  endDeviceSession,
  enrollCodeStatus,
  enrollDevice,
  findActiveDevice,
  listDevices,
  revokeDevice,
  sha256
} from '../server/domain/devices'
import { assertSessionCurrent, type SessionClaims } from '../server/domain/session'
import { createTenant, enrollTestDevice, loginOn, type TestDevice, type TestTenant } from './helpers'

const PIN = { admin: '1111', mesera: '3333', cocina: '5555' } as const
const ip = () => `ip-${uuidv7()}`

describe('dispositivos autorizados', () => {
  let t: TestTenant
  let other: TestTenant

  beforeAll(async () => {
    t = await createTenant('disp')
    other = await createTenant('disp-otro')
  })
  afterAll(() => closeDb())

  const newCode = (name = 'Tablet barra', tenantId = t.id) => withTenant(tenantId, (ctx) => createEnrollCode(ctx, { name, createdBy: t.users.admin }))

  /** Lo que el servidor arma de la cookie de sesión + la cookie `device` de la petición */
  const claims = (device: TestDevice, sid: string, userId = t.users.mesera, over: Partial<SessionClaims> = {}): SessionClaims => ({
    userId,
    role: userId === t.users.admin ? 'admin' : 'mesero',
    sessionVersion: 1,
    frame: false,
    deviceId: device.id,
    sid,
    deviceHash: device.hash,
    ...over
  })
  const check = (c: SessionClaims, tenantId = t.id) => withTenant(tenantId, ({ tx }) => assertSessionCurrent(tx, c))

  describe('autorizar con código', () => {
    it('el código canjeado crea el aparato con token de 32 bytes; en BD solo van los hashes', async () => {
      const code = await newCode('Tablet barra')
      expect(code.code).toMatch(/^\d{6}$/)
      expect(code.url).toMatch(new RegExp(`^/autorizar\\?code=${code.code}&tenant=[a-z0-9-]+$`))
      expect(new Date(code.expiresAt).getTime() - Date.now()).toBeGreaterThan(9 * 60_000)

      const { device, token } = await enrollDevice({ tenantId: t.id, code: code.code, ip: ip() })
      expect(Buffer.from(token, 'base64url')).toHaveLength(32)
      expect(device.name).toBe('Tablet barra')

      const [row] = await withTenant(t.id, ({ tx }) => tx.select().from(devices).where(eq(devices.id, device.id)))
      expect(row!.tokenHash).toBe(sha256(token))
      expect(JSON.stringify(row)).not.toContain(token)
      const [stored] = await withTenant(t.id, ({ tx }) => tx.select().from(deviceEnrollCodes).where(eq(deviceEnrollCodes.id, code.id)))
      expect(stored!.codeHash).toBe(sha256(code.code))
      expect(stored!.usedAt).not.toBeNull()
      expect(await withTenant(t.id, ({ tx }) => enrollCodeStatus(tx, code.id))).toMatchObject({ status: 'used', device: { id: device.id, name: 'Tablet barra' } })
    })

    it('el nombre que escribe el aparato reemplaza al del código', async () => {
      const code = await newCode('Sin nombre')
      const { device } = await enrollDevice({ tenantId: t.id, code: code.code, name: '  Caja 2 ', ip: ip() })
      expect(device.name).toBe('Caja 2')
    })

    it('un código usado, vencido o inventado responde 400 con su código y mensaje en español', async () => {
      const used = await newCode()
      await enrollDevice({ tenantId: t.id, code: used.code, ip: ip() })
      await expect(enrollDevice({ tenantId: t.id, code: used.code, ip: ip() })).rejects.toMatchObject({ statusCode: 400, code: 'enroll_code_used', message: expect.stringContaining('ya se usó') })

      const expired = await newCode()
      await withTenant(t.id, ({ tx }) => tx.update(deviceEnrollCodes).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(deviceEnrollCodes.id, expired.id)))
      await expect(enrollDevice({ tenantId: t.id, code: expired.code, ip: ip() })).rejects.toMatchObject({ statusCode: 400, code: 'enroll_code_expired', message: expect.stringContaining('venció') })
      expect(await withTenant(t.id, ({ tx }) => enrollCodeStatus(tx, expired.id))).toMatchObject({ status: 'expired', device: null })

      // Un código de otro restaurante no existe aquí (RLS)
      const foreign = await newCode('Ajeno', other.id)
      await expect(enrollDevice({ tenantId: t.id, code: foreign.code, ip: ip() })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('10 códigos errados desde una IP la frenan, aunque luego traiga uno válido; otra IP sigue', async () => {
      const attacker = ip()
      const left: number[] = []
      for (let i = 0; i < 10; i++) {
        const err = await enrollDevice({ tenantId: t.id, code: String(900000 + i), ip: attacker }).catch((e) => e)
        left.push(err.data.attemptsLeft)
      }
      expect(left.at(-1)).toBe(0)
      const valid = await newCode()
      await expect(enrollDevice({ tenantId: t.id, code: valid.code, ip: attacker })).rejects.toMatchObject({ statusCode: 429, code: 'too_many_attempts', data: { scope: 'enroll' } })
      await expect(enrollDevice({ tenantId: t.id, code: valid.code, ip: ip() })).resolves.toMatchObject({ device: { name: 'Tablet barra' } })
    })

    it('reautorizar un aparato revoca su token anterior', async () => {
      const first = await enrollTestDevice(t.id, 'Reautorizado')
      const code = await newCode('Reautorizado')
      await enrollDevice({ tenantId: t.id, code: code.code, ip: ip(), previousTokenHash: first.hash })
      expect(await withTenant(t.id, ({ tx }) => findActiveDevice(tx, first.hash))).toBeNull()
    })
  })

  describe('lista del personal y login exigen el aparato', () => {
    it('sin token, con token inventado, revocado o de otro restaurante no hay aparato (staff y login → 403)', async () => {
      const dev = await enrollTestDevice(t.id)
      expect(await withTenant(t.id, ({ tx }) => findActiveDevice(tx, dev.hash))).toMatchObject({ id: dev.id })
      expect(await withTenant(t.id, ({ tx }) => findActiveDevice(tx, sha256('inventado')))).toBeNull()
      expect(await withTenant(other.id, ({ tx }) => findActiveDevice(tx, dev.hash))).toBeNull()
      await withTenant(t.id, ({ tx }) => revokeDevice(tx, dev.id))
      expect(await withTenant(t.id, ({ tx }) => findActiveDevice(tx, dev.hash))).toBeNull()
      // Revocado entre la lectura de la cookie y el PIN: el login tampoco entra
      await expect(loginOn(dev, { tenantId: t.id, userId: t.users.mesera, pin: PIN.mesera })).rejects.toMatchObject({ statusCode: 403, code: 'device_not_enrolled' })
    })

    it('last_seen_at se escribe como mucho cada 5 minutos', async () => {
      const dev = await enrollTestDevice(t.id)
      const seen = () => withTenant(t.id, async ({ tx }) => (await tx.select().from(devices).where(eq(devices.id, dev.id)))[0]!.lastSeenAt!.getTime())
      const old = new Date(Date.now() - 60_000)
      await withTenant(t.id, ({ tx }) => tx.update(devices).set({ lastSeenAt: old }).where(eq(devices.id, dev.id)))
      await withTenant(t.id, ({ tx }) => findActiveDevice(tx, dev.hash))
      expect(await seen()).toBe(old.getTime())
      await withTenant(t.id, ({ tx }) => tx.update(devices).set({ lastSeenAt: new Date(Date.now() - 6 * 60_000) }).where(eq(devices.id, dev.id)))
      await withTenant(t.id, ({ tx }) => findActiveDevice(tx, dev.hash))
      expect(Date.now() - (await seen())).toBeLessThan(5_000)
    })
  })

  describe('sesión ligada al aparato', () => {
    it('vale con su aparato y su sid; revocar el aparato la tumba con 401 device_revoked', async () => {
      const dev = await enrollTestDevice(t.id)
      const { sessionId } = await loginOn(dev, { tenantId: t.id, userId: t.users.mesera, pin: PIN.mesera })
      await expect(check(claims(dev, sessionId))).resolves.toBeUndefined()
      await withTenant(t.id, ({ tx }) => revokeDevice(tx, dev.id, null))
      await expect(check(claims(dev, sessionId))).rejects.toMatchObject({ statusCode: 401, code: 'device_revoked' })
    })

    it('el logout invalida la cookie copiada; un login nuevo en el aparato también', async () => {
      const dev = await enrollTestDevice(t.id)
      const first = await loginOn(dev, { tenantId: t.id, userId: t.users.mesera, pin: PIN.mesera })
      const copy = claims(dev, first.sessionId)
      await withTenant(t.id, ({ tx }) => endDeviceSession(tx, dev.id, first.sessionId))
      await expect(check(copy)).rejects.toMatchObject({ statusCode: 401, code: 'session_revoked' })

      const second = await loginOn(dev, { tenantId: t.id, userId: t.users.mesera, pin: PIN.mesera })
      const third = await loginOn(dev, { tenantId: t.id, userId: t.users.cocina, pin: PIN.cocina })
      await expect(check(claims(dev, second.sessionId))).rejects.toMatchObject({ code: 'session_revoked' })
      await expect(check(claims(dev, third.sessionId, t.users.cocina, { role: 'cocina' }))).resolves.toBeUndefined()
      // Un logout con un sid viejo no cierra la sesión vigente
      await withTenant(t.id, ({ tx }) => endDeviceSession(tx, dev.id, second.sessionId))
      await expect(check(claims(dev, third.sessionId, t.users.cocina, { role: 'cocina' }))).resolves.toBeUndefined()
    })

    it('la cookie de sesión copiada a otro navegador (sin la cookie del aparato) no sirve', async () => {
      const dev = await enrollTestDevice(t.id)
      const { sessionId } = await loginOn(dev, { tenantId: t.id, userId: t.users.mesera, pin: PIN.mesera })
      await expect(check(claims(dev, sessionId, t.users.mesera, { deviceHash: null }))).rejects.toMatchObject({ code: 'session_revoked' })
      const otherDev = await enrollTestDevice(t.id)
      await expect(check(claims(dev, sessionId, t.users.mesera, { deviceHash: otherDev.hash }))).rejects.toMatchObject({ code: 'session_revoked' })
    })

    it('una sesión de antes de los aparatos (sin d ni sid) queda revocada', async () => {
      await expect(check({ userId: t.users.mesera, role: 'mesero', sessionVersion: 1, frame: false, deviceHash: null })).rejects.toMatchObject({ code: 'session_revoked' })
    })

    it('el marco de /demo no necesita cookie de aparato: lo acota la época de demo', async () => {
      const frame: SessionClaims = { userId: t.users.mesera, role: 'mesero', sessionVersion: 1, frame: true, demoEpoch: 0, deviceHash: null }
      await expect(check(frame)).resolves.toBeUndefined()
      await expect(check({ ...frame, demoEpoch: 7 })).rejects.toMatchObject({ code: 'invalid_demo_frame' })
    })
  })

  describe('freno de PIN por (persona, aparato)', () => {
    it('5 fallos de A en el aparato X no impiden que A entre desde Y; el desbloqueo del admin limpia X', async () => {
      const x = await enrollTestDevice(t.id, 'X')
      const y = await enrollTestDevice(t.id, 'Y')
      const userId = t.users.mesera
      for (let i = 0; i < 5; i++) {
        await expect(loginOn(x, { tenantId: t.id, userId, pin: '0000' })).rejects.toMatchObject({ code: 'invalid_pin' })
      }
      const locked = await loginOn(x, { tenantId: t.id, userId, pin: PIN.mesera }).catch((e) => e)
      expect(locked).toMatchObject({ statusCode: 429, code: 'too_many_attempts', data: { scope: 'user_device' } })
      expect(locked.data.retryAfterSeconds).toBeLessThanOrEqual(30)

      await expect(loginOn(y, { tenantId: t.id, userId, pin: PIN.mesera })).resolves.toMatchObject({ user: { id: userId } })
      // Otra persona en X tampoco queda frenada
      await expect(loginOn(x, { tenantId: t.id, userId: t.users.cocina, pin: PIN.cocina })).resolves.toMatchObject({ user: { role: 'cocina' } })

      expect(await withTenant(t.id, ({ tx }) => unlockUser(tx, userId))).toBeGreaterThanOrEqual(1)
      await expect(loginOn(x, { tenantId: t.id, userId, pin: PIN.mesera })).resolves.toMatchObject({ user: { id: userId } })
    })
  })

  describe('admin › dispositivos', () => {
    it('lista con quién lo autorizó y cuál es el actual; no deja revocar el propio', async () => {
      const dev = await enrollTestDevice(t.id, 'Admin')
      const rows = await withTenant(t.id, ({ tx }) => listDevices(tx, dev.id))
      const mine = rows.find((r) => r.id === dev.id)!
      expect(mine).toMatchObject({ name: 'Admin', current: true, revokedAt: null })
      expect(Object.keys(mine)).not.toContain('tokenHash')
      const fromAdmin = await newCode('Desde admin')
      const enrolled = await enrollDevice({ tenantId: t.id, code: fromAdmin.code, ip: ip() })
      const listed = (await withTenant(t.id, ({ tx }) => listDevices(tx, dev.id))).find((r) => r.id === enrolled.device.id)!
      expect(listed.createdBy).toMatchObject({ id: t.users.admin, name: expect.stringContaining('Andrea') })
      await expect(withTenant(t.id, ({ tx }) => revokeDevice(tx, dev.id, dev.id))).rejects.toMatchObject({ statusCode: 409, code: 'cannot_revoke_current' })
    })
  })
})

describe('reinicio de demo', () => {
  afterAll(() => closeDb())

  it('conserva los dispositivos autorizados y la sesión del presentador', async () => {
    await seedDemo({ history: false })
    const dev = await enrollTestDevice(DEMO_TENANT_ID, 'Portátil del presentador')
    const admin = stableId(`${DEMO_TENANT_SLUG}:user:admin`)
    const { sessionId } = await loginOn(dev, { tenantId: DEMO_TENANT_ID, userId: admin, pin: PIN.admin })

    await seedDemo({ history: false })

    expect(await withTenant(DEMO_TENANT_ID, ({ tx }) => findActiveDevice(tx, dev.hash))).toMatchObject({ id: dev.id })
    await expect(
      withTenant(DEMO_TENANT_ID, ({ tx }) =>
        assertSessionCurrent(tx, { userId: admin, role: 'admin', sessionVersion: 1, frame: false, deviceId: dev.id, sid: sessionId, deviceHash: dev.hash })
      )
    ).resolves.toBeUndefined()
  })
})
