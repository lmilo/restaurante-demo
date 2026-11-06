import { randomBytes } from 'node:crypto'
import { eq, inArray } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { closeDb, usePlatformDb } from '../server/db/client'
import { platformAuditLog, platformSessions, platformUsers } from '../server/db/schema'
import { DomainError } from '../server/domain/errors'
import { confirmEnrollment, loginWithPassword, startEnrollment, verifySecondFactor } from '../server/domain/platform/auth'
import { DUMMY_HASH, hashPassword, verifyPassword } from '../server/domain/platform/password'
import { consumeRecoveryCode, generateRecoveryCodes } from '../server/domain/platform/recovery'
import { open, seal } from '../server/domain/platform/secretBox'
import { createSession, markMfa, readSession, revokeSession, SESSION_IDLE_MS, SESSION_MAX_MS } from '../server/domain/platform/sessions'
import { base32Decode, base32Encode, generateSecret, hotp, otpauthUri, totpAt, verifyTotp } from '../server/domain/platform/totp'
import { createPlatformUser, resetTwoFactor, setActive } from '../server/domain/platform/users'

const db = () => usePlatformDb()
const MIN = 60_000

const expectDomain = async (p: Promise<unknown>, code: string, status?: number) => {
  const err = await p.then(
    () => null,
    (e) => e
  )
  expect(err).toBeInstanceOf(DomainError)
  expect((err as DomainError).code).toBe(code)
  if (status) expect((err as DomainError).statusCode).toBe(status)
  return err as DomainError
}

const created: { id: string; email: string; password: string }[] = []
async function newUser(opts: { password?: string } = {}) {
  const password = opts.password ?? `pw-${randomBytes(9).toString('hex')}`
  const email = `qa-${randomBytes(4).toString('hex')}@otraronda.test`
  const u = await createPlatformUser({ email, name: 'QA Test', password })
  created.push({ id: u.id, email, password })
  return { ...u, password }
}

/** Login + lectura de la sesión recién creada (sin MFA) */
async function loggedIn(u: { email: string; password: string }, now = new Date()) {
  const { token, next } = await loginWithPassword(u.email, u.password, { ip: '203.0.113.7', ua: 'vitest' }, now)
  const ctx = (await readSession(token, now))!
  return { token, next, ctx }
}

/** Usuario con 2FA ya enrolado: devuelve secreto y códigos de recuperación */
async function enrolledUser() {
  const u = await newUser()
  const { ctx } = await loggedIn(u)
  const { secret } = await startEnrollment(ctx)
  const { recoveryCodes } = await confirmEnrollment(ctx, totpAt(secret))
  return { ...u, secret, recoveryCodes }
}

afterAll(() => closeDb())

describe('TOTP (RFC 6238)', () => {
  const key = Buffer.from('12345678901234567890')
  const vectors: [number, string][] = [
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037']
  ]

  it('el núcleo HOTP da los vectores del RFC con 8 dígitos', () => {
    for (const [t, expected] of vectors) expect(hotp(key, Math.floor(t / 30), 8)).toBe(expected)
  })

  it('la API pública (6 dígitos) coincide con el final de cada vector', () => {
    const secret = base32Encode(key)
    for (const [t, expected] of vectors) expect(totpAt(secret, t * 1000)).toBe(expected.slice(-6))
  })

  it('base32 ida y vuelta (RFC 4648)', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI')
    expect(base32Decode('MZXW6YTBOI').toString()).toBe('foobar')
    for (let n = 1; n <= 32; n++) {
      const buf = randomBytes(n)
      expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true)
    }
    expect(generateSecret()).toMatch(/^[A-Z2-7]{32}$/)
    expect(() => base32Decode('1!')).toThrow()
  })

  it('acepta ±1 paso y rechaza fuera de la ventana', () => {
    const secret = generateSecret()
    const t = 1_700_000_000_000
    const stepOf = (ms: number) => Math.floor(ms / 30_000)
    expect(verifyTotp(secret, totpAt(secret, t), t)).toBe(stepOf(t))
    expect(verifyTotp(secret, totpAt(secret, t - 30_000), t)).toBe(stepOf(t) - 1)
    expect(verifyTotp(secret, totpAt(secret, t + 30_000), t)).toBe(stepOf(t) + 1)
    expect(verifyTotp(secret, totpAt(secret, t - 60_000), t)).toBeNull()
    expect(verifyTotp(secret, totpAt(secret, t + 60_000), t)).toBeNull()
    expect(verifyTotp(secret, 'abcdef', t)).toBeNull()
    expect(verifyTotp(secret, '12345', t)).toBeNull()
  })

  it('anti-replay: un step ya usado o anterior no sirve', () => {
    const secret = generateSecret()
    const t = 1_700_000_000_000
    const code = totpAt(secret, t)
    const step = verifyTotp(secret, code, t, null)!
    expect(verifyTotp(secret, code, t, step)).toBeNull()
    expect(verifyTotp(secret, totpAt(secret, t - 30_000), t, step)).toBeNull()
    expect(verifyTotp(secret, totpAt(secret, t + 30_000), t, step)).toBe(step + 1)
  })

  it('arma la URI otpauth con el emisor Otra Ronda', () => {
    expect(otpauthUri('a@b.co', 'ABC234')).toBe('otpauth://totp/Otra%20Ronda:a%40b.co?secret=ABC234&issuer=Otra%20Ronda&algorithm=SHA1&digits=6&period=30')
  })
})

describe('secretBox (AES-256-GCM)', () => {
  it('ida y vuelta, con formato v1 y IV distinto cada vez', () => {
    const a = seal('JBSWY3DPEHPK3PXP')
    expect(a).toMatch(/^v1:[^:]+:[^:]+:[^:]+$/)
    expect(open(a)).toBe('JBSWY3DPEHPK3PXP')
    expect(seal('JBSWY3DPEHPK3PXP')).not.toBe(a)
  })

  it('un tag o un texto cifrado alterado falla', () => {
    const [v, iv, tag, ct] = seal('secreto').split(':') as [string, string, string, string]
    const flip = (b64: string) => {
      const b = Buffer.from(b64, 'base64')
      b[0] = b[0]! ^ 1
      return b.toString('base64')
    }
    expect(() => open([v, iv, flip(tag), ct].join(':'))).toThrow()
    expect(() => open([v, iv, tag, flip(ct)].join(':'))).toThrow()
    expect(() => open('v2:a:b:c')).toThrow(/Formato/)
  })

  it('error claro si falta la llave o no mide 32 bytes', () => {
    const saved = process.env.NUXT_PLATFORM_SECRET_KEY
    try {
      delete process.env.NUXT_PLATFORM_SECRET_KEY
      expect(() => seal('x')).toThrow(/NUXT_PLATFORM_SECRET_KEY/)
      process.env.NUXT_PLATFORM_SECRET_KEY = Buffer.alloc(16).toString('base64')
      expect(() => seal('x')).toThrow(/32 bytes/)
    } finally {
      process.env.NUXT_PLATFORM_SECRET_KEY = saved
    }
  })
})

describe('contraseñas (scrypt)', () => {
  it('verifica la buena, rechaza la mala y usa el formato esperado', async () => {
    const h = await hashPassword('una contraseña larga')
    expect(h).toMatch(/^scrypt\$32768\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/)
    expect(Buffer.from(h.split('$')[4]!, 'base64')).toHaveLength(16)
    expect(Buffer.from(h.split('$')[5]!, 'base64')).toHaveLength(64)
    expect(await verifyPassword('una contraseña larga', h)).toBe(true)
    expect(await verifyPassword('otra contraseña larga', h)).toBe(false)
    expect(await verifyPassword('x', 'basura')).toBe(false)
    expect(await verifyPassword('x', DUMMY_HASH)).toBe(false)
  })

  it('exige 12 caracteres al crear', async () => {
    await expectDomain(createPlatformUser({ email: 'corta@otraronda.test', name: 'X', password: '12345678901' }), 'weak_password', 400)
  })
})

describe('códigos de recuperación', () => {
  it('son 8 con formato xxxx-xxxx, se guardan como hash y consumir uno lo quita', () => {
    const { plain, hashes } = generateRecoveryCodes()
    expect(plain).toHaveLength(8)
    for (const c of plain) expect(c).toMatch(/^[abcdefghjkmnpqrstuvwxyz23456789]{4}-[abcdefghjkmnpqrstuvwxyz23456789]{4}$/)
    expect(hashes.every((h) => /^[0-9a-f]{64}$/.test(h))).toBe(true)
    const rest = consumeRecoveryCode(hashes, plain[3]!.toUpperCase())!
    expect(rest).toHaveLength(7)
    expect(consumeRecoveryCode(rest, plain[3]!)).toBeNull()
  })
})

describe('login con contraseña', () => {
  it('correo inexistente y contraseña mala dan el MISMO error', async () => {
    const u = await newUser()
    const a = await expectDomain(loginWithPassword('nadie@otraronda.test', 'cualquiera-123456'), 'invalid_credentials', 401)
    const b = await expectDomain(loginWithPassword(u.email, 'contraseña-incorrecta'), 'invalid_credentials', 401)
    expect(a.message).toBe('Correo o contraseña incorrectos')
    expect(b.message).toBe(a.message)
    expect(b.data).toEqual(a.data)
  })

  it('normaliza el correo a minúsculas y dice si toca enrolar o verificar', async () => {
    const u = await newUser()
    const r = await loginWithPassword(u.email.toUpperCase(), u.password)
    expect(r.next).toBe('enroll')
    expect(r.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    const e = await enrolledUser()
    expect((await loginWithPassword(e.email, e.password)).next).toBe('verify')
  })

  it('5 fallos son libres; del sexto la cuenta se bloquea pero la respuesta sigue siendo el mismo 401 (sin enumerar cuentas)', async () => {
    const u = await newUser()
    const t0 = new Date()
    const unknown = await expectDomain(loginWithPassword('no-existe@example.test', 'mala-contraseña', {}, t0), 'invalid_credentials', 401)
    for (let i = 0; i < 5; i++) await expectDomain(loginWithPassword(u.email, 'mala-contraseña', {}, t0), 'invalid_credentials', 401)
    // Sexto fallo: ya bloquea, pero igual que un correo inexistente: mismo código, mismo texto, misma forma
    const err = await expectDomain(loginWithPassword(u.email, 'mala-contraseña', {}, t0), 'invalid_credentials', 401)
    expect(err.message).toBe(unknown.message)
    expect(err.data).toEqual(unknown.data)
    const [locked0] = await db().select().from(platformUsers).where(eq(platformUsers.id, u.id))
    expect(locked0!.lockedUntil!.getTime()).toBe(t0.getTime() + MIN)
    // Bloqueada, ni la contraseña correcta entra, y sigue siendo el mismo 401
    const locked = await expectDomain(loginWithPassword(u.email, u.password, {}, new Date(t0.getTime() + 10_000)), 'invalid_credentials', 401)
    expect(locked.message).toBe(unknown.message)
    expect(locked.data).toEqual(unknown.data)
    // Pasado el bloqueo entra; sin 2FA, acertar limpia el contador
    expect((await loginWithPassword(u.email, u.password, {}, new Date(t0.getTime() + MIN + 1))).next).toBe('enroll')
    const [row] = await db().select().from(platformUsers).where(eq(platformUsers.id, u.id))
    expect(row!.failedLogins).toBe(0)
  })

  it('la escalera crece: el séptimo fallo bloquea 2 min', async () => {
    const u = await newUser()
    const t0 = new Date()
    for (let i = 0; i < 6; i++) await loginWithPassword(u.email, 'mala-contraseña', {}, t0).catch(() => null)
    await expectDomain(loginWithPassword(u.email, 'mala-contraseña', {}, new Date(t0.getTime() + MIN + 1)), 'invalid_credentials')
    const [row] = await db().select().from(platformUsers).where(eq(platformUsers.id, u.id))
    expect(row!.lockedUntil!.getTime()).toBe(t0.getTime() + MIN + 1 + 2 * MIN)
  })

  it('un usuario inactivo no entra y recibe el mismo error genérico', async () => {
    const u = await newUser()
    await setActive(u.email, false)
    await expectDomain(loginWithPassword(u.email, u.password), 'invalid_credentials', 401)
    await setActive(u.email, true)
    expect((await loginWithPassword(u.email, u.password)).next).toBe('enroll')
  })
})

describe('sesiones', () => {
  it('sin MFA la sesión no tiene mfa_at; markMfa rota el token y el viejo deja de servir', async () => {
    const u = await newUser()
    const { token, ctx } = await loggedIn(u)
    expect(ctx.session.mfaAt).toBeNull()
    const fresh = await markMfa(ctx.session.id)
    expect(fresh).not.toBe(token)
    expect(await readSession(token)).toBeNull()
    const after = (await readSession(fresh))!
    expect(after.session.mfaAt).not.toBeNull()
    expect(after.session.expiresAt.getTime()).toBe(ctx.session.expiresAt.getTime())
  })

  it('en BD solo se guarda el sha256 del token', async () => {
    const u = await newUser()
    const { token } = await loggedIn(u)
    const rows = await db().select().from(platformSessions).where(eq(platformSessions.userId, u.id))
    expect(rows).toHaveLength(1)
    expect(rows[0]!.tokenHash).toMatch(/^[0-9a-f]{64}$/)
    expect(rows[0]!.tokenHash).not.toContain(token)
  })

  it('vence a los 30 min de inactividad y last_seen se toca como mucho una vez por minuto', async () => {
    const u = await newUser()
    const t0 = new Date()
    const { token, sessionId } = await createSession(u.id, {}, t0)
    const seen = async () => (await db().select().from(platformSessions).where(eq(platformSessions.id, sessionId)))[0]!.lastSeenAt.getTime()
    expect(await readSession(token, new Date(t0.getTime() + 30_000))).not.toBeNull()
    expect(await seen()).toBe(t0.getTime())
    expect(await readSession(token, new Date(t0.getTime() + 20 * MIN))).not.toBeNull()
    expect(await seen()).toBe(t0.getTime() + 20 * MIN)
    // 29 min después del último uso sigue viva; 31 min, no
    expect(await readSession(token, new Date(t0.getTime() + 49 * MIN))).not.toBeNull()
    expect(await readSession(token, new Date(t0.getTime() + 49 * MIN + SESSION_IDLE_MS + 1))).toBeNull()
  })

  it('vence en el tope absoluto de 8 h aunque se use sin parar', async () => {
    const u = await newUser()
    const t0 = new Date()
    const { token } = await createSession(u.id, {}, t0)
    for (let t = 20 * MIN; t < SESSION_MAX_MS; t += 20 * MIN) expect(await readSession(token, new Date(t0.getTime() + t))).not.toBeNull()
    expect(await readSession(token, new Date(t0.getTime() + SESSION_MAX_MS))).toBeNull()
  })

  it('revocar, resetTwoFactor y desactivar cierran las sesiones', async () => {
    const u = await newUser()
    const a = await createSession(u.id)
    await revokeSession(a.sessionId)
    expect(await readSession(a.token)).toBeNull()

    const b = await createSession(u.id)
    await resetTwoFactor(u.email)
    expect(await readSession(b.token)).toBeNull()

    const c = await createSession(u.id)
    expect(await readSession(c.token)).not.toBeNull()
    await setActive(u.email, false)
    expect(await readSession(c.token)).toBeNull()
  })

  it('un usuario desactivado invalida su sesión aunque no se haya revocado', async () => {
    const u = await newUser()
    const s = await createSession(u.id)
    await db().update(platformUsers).set({ active: false }).where(eq(platformUsers.id, u.id))
    expect(await readSession(s.token)).toBeNull()
  })

  it('un token inventado o vacío no abre nada', async () => {
    expect(await readSession('')).toBeNull()
    expect(await readSession(randomBytes(32).toString('base64url'))).toBeNull()
  })
})

describe('enrolamiento del 2FA', () => {
  it('setup, confirm con código válido devuelve 8 códigos y una sesión nueva con MFA', async () => {
    const u = await newUser()
    const { token, ctx } = await loggedIn(u)
    const setup = await startEnrollment(ctx)
    expect(setup.secret).toMatch(/^[A-Z2-7]{32}$/)
    expect(setup.otpauthUri).toContain(`secret=${setup.secret}`)
    expect(setup.otpauthUri).toContain('issuer=Otra%20Ronda')
    const [pending] = await db().select().from(platformUsers).where(eq(platformUsers.id, u.id))
    expect(pending!.totpSecretEnc).toMatch(/^v1:/)
    expect(pending!.totpSecretEnc).not.toContain(setup.secret)
    expect(pending!.totpConfirmedAt).toBeNull()

    const { recoveryCodes, token: mfaToken } = await confirmEnrollment(ctx, totpAt(setup.secret))
    expect(recoveryCodes).toHaveLength(8)
    expect(await readSession(token)).toBeNull()
    expect((await readSession(mfaToken))!.session.mfaAt).not.toBeNull()
    const [done] = await db().select().from(platformUsers).where(eq(platformUsers.id, u.id))
    expect(done!.totpConfirmedAt).not.toBeNull()
    expect(done!.totpLastStep).not.toBeNull()
    expect(done!.recoveryCodes).toHaveLength(8)
    expect(JSON.stringify(done!.recoveryCodes)).not.toContain(recoveryCodes[0]!)
  })

  it('un código malo falla, cuenta en el freno y no confirma', async () => {
    const u = await newUser()
    const { ctx } = await loggedIn(u)
    const { secret } = await startEnrollment(ctx)
    const good = totpAt(secret)
    const bad = good.slice(0, 5) + String((Number(good[5]) + 1) % 10)
    await expectDomain(confirmEnrollment(ctx, bad), 'invalid_code', 400)
    const [row] = await db().select().from(platformUsers).where(eq(platformUsers.id, u.id))
    expect(row!.totpConfirmedAt).toBeNull()
    expect(row!.failedLogins).toBe(1)
  })

  it('confirm sin setup previo falla', async () => {
    const u = await newUser()
    const { ctx } = await loggedIn(u)
    await expectDomain(confirmEnrollment(ctx, '123456'), 'no_pending_enrollment', 400)
  })

  it('setup de nuevo tras confirmar da 409 already_enrolled', async () => {
    const e = await enrolledUser()
    const { ctx } = await loggedIn(e)
    await expectDomain(startEnrollment(ctx), 'already_enrolled', 409)
    await expectDomain(confirmEnrollment(ctx, '123456'), 'already_enrolled', 409)
  })

  it('el freno por cuenta también protege el confirm', async () => {
    const u = await newUser()
    const { ctx } = await loggedIn(u)
    await startEnrollment(ctx)
    for (let i = 0; i < 5; i++) await confirmEnrollment(ctx, '000000').catch(() => null)
    const err = await expectDomain(confirmEnrollment(ctx, '000000'), 'account_locked', 429)
    expect(err.data?.retryAfterMs).toBeGreaterThan(0)
  })
})

describe('segundo factor', () => {
  it('TOTP: el código del mismo step ya usado se rechaza (anti-replay), el siguiente sirve', async () => {
    const e = await enrolledUser()
    const { ctx, token } = await loggedIn(e)
    // Enrolar consumió un step: repetir ese mismo código es un replay (el instante sale del step guardado, sin depender del reloj)
    const [row] = await db().select().from(platformUsers).where(eq(platformUsers.id, e.id))
    const now = new Date(row!.totpLastStep! * 30_000 + 1000)
    await expectDomain(verifySecondFactor(ctx, { code: totpAt(e.secret, now.getTime()) }, now), 'code_already_used', 400)
    // Un reuso no es adivinar: no suma al freno, y un código equivocado sigue siendo invalid_code
    expect((await db().select().from(platformUsers).where(eq(platformUsers.id, e.id)))[0]!.failedLogins).toBe(0)
    await expectDomain(verifySecondFactor(ctx, { code: '000000' }, now), 'invalid_code', 400)
    const later = new Date(now.getTime() + 30_000)
    const { token: mfaToken } = await verifySecondFactor(ctx, { code: totpAt(e.secret, later.getTime()) }, later)
    expect(await readSession(token)).toBeNull()
    expect((await readSession(mfaToken))!.session.mfaAt).not.toBeNull()
    // Y ese mismo código no abre otra sesión
    const second = await loggedIn(e)
    await expectDomain(verifySecondFactor(second.ctx, { code: totpAt(e.secret, later.getTime()) }, later), 'code_already_used')
  })

  it('un código de recuperación sirve una sola vez y queda en auditoría', async () => {
    const e = await enrolledUser()
    const code = e.recoveryCodes[2]!
    const a = await loggedIn(e)
    const { token } = await verifySecondFactor(a.ctx, { recoveryCode: code })
    expect((await readSession(token))!.session.mfaAt).not.toBeNull()
    const b = await loggedIn(e)
    await expectDomain(verifySecondFactor(b.ctx, { recoveryCode: code }), 'invalid_code')
    const [row] = await db().select().from(platformUsers).where(eq(platformUsers.id, e.id))
    expect(row!.recoveryCodes).toHaveLength(7)
    const logs = await db().select().from(platformAuditLog).where(eq(platformAuditLog.actorId, e.id))
    expect(logs.filter((l) => l.action === 'platform.recovery_code_used')).toHaveLength(1)
  })

  it('fallar el 2FA suma al mismo freno y acabar bien lo limpia', async () => {
    const e = await enrolledUser()
    const { ctx } = await loggedIn(e)
    for (let i = 0; i < 5; i++) await verifySecondFactor(ctx, { recoveryCode: 'zzzz-zzzz' }).catch(() => null)
    const err = await expectDomain(verifySecondFactor(ctx, { recoveryCode: 'zzzz-zzzz' }), 'account_locked', 429)
    expect(err.data?.retryAfterMs).toBeGreaterThan(0)
    // Con la cuenta frenada ni el código bueno entra
    await expectDomain(verifySecondFactor(ctx, { recoveryCode: e.recoveryCodes[0]! }), 'account_locked')
    await expectDomain(loginWithPassword(e.email, e.password), 'invalid_credentials', 401)
  })

  it('acertar la contraseña no reinicia el contador de un usuario con 2FA (no se puede adivinar el TOTP por rondas)', async () => {
    const e = await enrolledUser()
    for (let round = 0; round < 3; round++) {
      const { ctx } = await loggedIn(e)
      await verifySecondFactor(ctx, { recoveryCode: 'zzzz-zzzz' }).catch(() => null)
    }
    const [row] = await db().select().from(platformUsers).where(eq(platformUsers.id, e.id))
    expect(row!.failedLogins).toBe(3)
  })

  it('verificar sin haber enrolado da 409 not_enrolled', async () => {
    const u = await newUser()
    const { ctx } = await loggedIn(u)
    await expectDomain(verifySecondFactor(ctx, { code: '123456' }), 'not_enrolled', 409)
  })

  it('resetTwoFactor borra secreto y códigos; el siguiente ingreso vuelve a enrolar', async () => {
    const e = await enrolledUser()
    await resetTwoFactor(e.email)
    const [row] = await db().select().from(platformUsers).where(eq(platformUsers.id, e.id))
    expect(row).toMatchObject({ totpSecretEnc: null, totpConfirmedAt: null, totpLastStep: null, recoveryCodes: [] })
    expect((await loginWithPassword(e.email, e.password)).next).toBe('enroll')
  })
})

describe('auditoría', () => {
  it('escribe las acciones y ningún detail contiene contraseñas, secretos, tokens ni códigos', async () => {
    const u = await newUser()
    const { token, ctx } = await loggedIn(u)
    const { secret } = await startEnrollment(ctx)
    const { recoveryCodes, token: mfaToken } = await confirmEnrollment(ctx, totpAt(secret))
    const second = await loggedIn(u)
    await verifySecondFactor(second.ctx, { recoveryCode: recoveryCodes[0]! })
    await setActive(u.email, false)
    await setActive(u.email, true)
    await resetTwoFactor(u.email)

    const logs = await db().select().from(platformAuditLog).where(inArray(platformAuditLog.actorId, [u.id]))
    const all = await db().select().from(platformAuditLog).orderBy(platformAuditLog.id)
    const mine = all.filter((l) => l.actorId === u.id || (l.detail as { userId?: string }).userId === u.id)
    const actions = new Set(mine.map((l) => l.action))
    for (const a of ['platform.login', 'platform.2fa_enrolled', 'platform.recovery_code_used', 'platform.user_created', 'platform.2fa_reset', 'platform.user_disabled', 'platform.user_enabled']) {
      expect(actions, a).toContain(a)
    }
    expect(logs.length).toBeGreaterThan(0)

    // Recorre TODO el rastro (cualquier fila) buscando los valores sensibles de este usuario
    const dump = JSON.stringify(all.map((l) => ({ action: l.action, detail: l.detail })))
    for (const secretValue of [u.password, secret, token, mfaToken, second.token, ...recoveryCodes]) expect(dump).not.toContain(secretValue)
    expect(dump).not.toContain('scrypt$')
  })
})
