import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { loginThrottle, users } from '../server/db/schema'
import { withTenant } from '../server/db/tenant'
import { updateUser } from '../server/domain/admin'
import { randomUUID } from 'node:crypto'
import { lockMsFor, loginWithPin, POLICY, verifyPin } from '../server/domain/auth'
import { uuidv7 } from '../server/db/tenant'
import { clientIpFrom } from '../server/utils/clientIp'
import { createTenant, enrollTestDevice, type TestDevice, type TestTenant } from './helpers'

// PINs de la semilla (server/db/seed-data.ts): admin 1111, cajero 2222, mesera1 3333, cocina 5555
const PIN = { admin: '1111', cajero: '2222', mesera: '3333', cocina: '5555' } as const

describe('IP del cliente y backoff (puro)', () => {
  it('sin proxy de confianza ignora X-Forwarded-For (lo escribe el cliente)', () => {
    expect(clientIpFrom('10.0.0.5', '1.2.3.4', 0)).toBe('10.0.0.5')
    expect(clientIpFrom(undefined, '1.2.3.4', 0)).toBe('unknown')
  })

  it('con N proxies toma la N-ésima IP desde el final, no la primera', () => {
    expect(clientIpFrom('10.0.0.1', 'falsa-1, falsa-2, 200.1.1.1', 1)).toBe('200.1.1.1')
    expect(clientIpFrom('10.0.0.1', 'falsa, 200.1.1.1, 10.0.0.9', 2)).toBe('200.1.1.1')
    // Cadena más corta que los saltos configurados: no confía en ella
    expect(clientIpFrom('10.0.0.1', '200.1.1.1', 2)).toBe('10.0.0.1')
  })

  it('bloqueo exponencial desde el umbral, con tope de 60 min', () => {
    expect(lockMsFor(4, 5)).toBe(0)
    expect(lockMsFor(5, 5)).toBe(60_000)
    expect(lockMsFor(6, 5)).toBe(120_000)
    expect(lockMsFor(8, 5)).toBe(480_000)
    expect(lockMsFor(30, 5)).toBe(60 * 60_000)
  })

  it('el freno por persona y dispositivo es corto: 30 s, 1 min, 2 min… con tope de 5 min', () => {
    const { free, baseMs, maxMs } = POLICY.user_device
    expect(free).toBe(5)
    expect([4, 5, 6, 7, 8, 9, 20].map((f) => lockMsFor(f, free, baseMs, maxMs))).toEqual([0, 30_000, 60_000, 120_000, 240_000, 300_000, 300_000])
  })
})

describe('login por PIN con freno persistente', () => {
  let t: TestTenant
  let dev: TestDevice
  const ip = () => `ip-${uuidv7()}`
  // Login desde el aparato autorizado del test
  const login = (input: { tenantId: string; userId: string; pin: string; ip: string }, deviceId = dev.id) =>
    loginWithPin({ ...input, deviceId, sessionId: randomUUID() })
  const subject = (userId: string) => `user:${userId}:dev:${dev.id}`

  beforeAll(async () => {
    t = await createTenant('auth')
    dev = await enrollTestDevice(t.id)
  })
  afterAll(() => closeDb())

  const throttleRow = (subject: string) =>
    withTenant(t.id, async ({ tx }) => (await tx.select().from(loginThrottle).where(eq(loginThrottle.subject, subject)))[0])

  it('el PIN correcto entra y devuelve la versión de sesión', async () => {
    const u = await login({ tenantId: t.id, userId: t.users.mesera, pin: PIN.mesera, ip: ip() })
    expect(u).toMatchObject({ id: t.users.mesera, role: 'mesero', sessionVersion: 1 })
  })

  it('el PIN de otra persona no sirve: compara solo contra el userId elegido', async () => {
    await expect(login({ tenantId: t.id, userId: t.users.mesera, pin: PIN.admin, ip: ip() })).rejects.toMatchObject({ code: 'invalid_pin' })
  })

  it('5 fallos bloquean al usuario en ese aparato aunque cambie de IP; el PIN correcto también recibe 429', async () => {
    const userId = t.users.cocina
    const left: number[] = []
    for (let i = 0; i < 5; i++) {
      const err = await login({ tenantId: t.id, userId, pin: '0000', ip: ip() }).catch((e) => e)
      expect(err).toMatchObject({ statusCode: 401, code: 'invalid_pin' })
      left.push(err.data.attemptsLeft)
    }
    expect(left).toEqual([4, 3, 2, 1, 0])
    const locked = await login({ tenantId: t.id, userId, pin: PIN.cocina, ip: ip() }).catch((e) => e)
    expect(locked).toMatchObject({ statusCode: 429, code: 'too_many_attempts' })
    expect(locked.data).toMatchObject({ scope: 'user_device' })
    expect(locked.data.retryAfterSeconds).toBeGreaterThan(20)
    expect(locked.data.retryAfterSeconds).toBeLessThanOrEqual(30)

    // Al vencer el bloqueo, el siguiente fallo bloquea el doble (backoff)
    await withTenant(t.id, ({ tx }) => tx.update(loginThrottle).set({ lockedUntil: new Date(Date.now() - 1000) }).where(eq(loginThrottle.subject, subject(userId))))
    await expect(login({ tenantId: t.id, userId, pin: '0000', ip: ip() })).rejects.toMatchObject({ code: 'invalid_pin' })
    const row = await throttleRow(subject(userId))
    expect(row!.fails).toBe(6)
    expect(row!.lockedUntil!.getTime() - Date.now()).toBeGreaterThan(50_000)

    // Un acierto (tras vencer) limpia el contador
    await withTenant(t.id, ({ tx }) => tx.update(loginThrottle).set({ lockedUntil: null }).where(eq(loginThrottle.subject, subject(userId))))
    await login({ tenantId: t.id, userId, pin: PIN.cocina, ip: ip() })
    expect((await throttleRow(subject(userId)))!.fails).toBe(0)
  })

  it('intentos concurrentes contra el mismo usuario no se saltan el freno (fila bloqueada)', async () => {
    const userId = t.users.cajero
    const results = await Promise.all(
      Array.from({ length: 10 }, () => login({ tenantId: t.id, userId, pin: '0000', ip: ip() }).catch((e) => e.code as string))
    )
    expect(results.filter((c) => c === 'invalid_pin')).toHaveLength(5)
    expect(results.filter((c) => c === 'too_many_attempts')).toHaveLength(5)
    expect((await throttleRow(subject(userId)))!.fails).toBe(5)
  })

  it('un userId inexistente o inactivo responde igual que un PIN errado (sin enumeración)', async () => {
    const ghost = await login({ tenantId: t.id, userId: uuidv7(), pin: '1234', ip: ip() }).catch((e) => e)
    const wrong = await login({ tenantId: t.id, userId: t.users.admin, pin: '9999', ip: ip() }).catch((e) => e)
    expect({ code: ghost.code, status: ghost.statusCode, keys: Object.keys(ghost.data) }).toEqual({ code: wrong.code, status: wrong.statusCode, keys: Object.keys(wrong.data) })
  })

  it('una IP que rota userIds se bloquea a los 30 fallos, aunque cada usuario lleve uno solo', async () => {
    const attacker = ip()
    for (let i = 0; i < 30; i++) {
      await expect(login({ tenantId: t.id, userId: uuidv7(), pin: '0000', ip: attacker })).rejects.toMatchObject({ code: 'invalid_pin' })
    }
    await expect(login({ tenantId: t.id, userId: t.users.admin, pin: PIN.admin, ip: attacker })).rejects.toMatchObject({ code: 'too_many_attempts' })
    // Otra IP sigue entrando
    await expect(login({ tenantId: t.id, userId: t.users.admin, pin: PIN.admin, ip: ip() })).resolves.toMatchObject({ role: 'admin' })
  })

  it('los fallos viejos caducan: pasado el día, el usuario vuelve a tener 5 intentos', async () => {
    // La mesera ya lleva 1 fallo (test del PIN ajeno): 3 más quedan por debajo del bloqueo
    const userId = t.users.mesera
    for (let i = 0; i < 3; i++) await login({ tenantId: t.id, userId, pin: '0000', ip: ip() }).catch(() => null)
    await withTenant(t.id, ({ tx }) =>
      tx.update(loginThrottle).set({ lastFailAt: sql`now() - interval '25 hours'` }).where(eq(loginThrottle.subject, subject(userId)))
    )
    const err = await login({ tenantId: t.id, userId, pin: '0000', ip: ip() }).catch((e) => e)
    expect(err.data.attemptsLeft).toBe(4)
  })

  it('la aprobación solo acepta los roles pedidos: el PIN correcto de una mesera no aprueba', async () => {
    const other = await createTenant('auth-aprob')
    await expect(
      verifyPin({ tenantId: other.id, userId: other.users.mesera, pin: PIN.mesera, ip: ip(), roles: ['admin', 'cajero'] })
    ).rejects.toMatchObject({ code: 'invalid_pin' })
    await expect(
      verifyPin({ tenantId: other.id, userId: other.users.cajero, pin: PIN.cajero, ip: ip(), roles: ['admin', 'cajero'] })
    ).resolves.toMatchObject({ role: 'cajero' })
  })

  it('cambiar rol, PIN o estado sube la versión de sesión; el nombre no', async () => {
    const other = await createTenant('auth-version')
    const version = () => withTenant(other.id, async ({ tx }) => (await tx.select().from(users).where(eq(users.id, other.users.mesera)))[0]!.sessionVersion)
    await other.as('admin', (ctx) => updateUser(ctx, other.users.mesera, { name: 'Otra' }))
    expect(await version()).toBe(1)
    await other.as('admin', (ctx) => updateUser(ctx, other.users.mesera, { pin: '4321' }))
    expect(await version()).toBe(2)
    await other.as('admin', (ctx) => updateUser(ctx, other.users.mesera, { role: 'cajero' }))
    await other.as('admin', (ctx) => updateUser(ctx, other.users.mesera, { active: false }))
    expect(await version()).toBe(4)
    await expect(verifyPin({ tenantId: other.id, userId: other.users.mesera, pin: '4321', ip: ip() })).rejects.toMatchObject({ code: 'invalid_pin' })
  })
})
