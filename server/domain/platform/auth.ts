import { eq } from 'drizzle-orm'
import { usePlatformDb, type Tx } from '../../db/client'
import { platformUsers } from '../../db/schema'
import { lockMsFor } from '../auth'
import { conflict, DomainError } from '../errors'
import { audit } from './audit'
import { DUMMY_HASH, verifyPassword } from './password'
import { consumeRecoveryCode, generateRecoveryCodes } from './recovery'
import { createSession, markMfaTx, type PlatformUser, type SessionCtx, type SessionMeta } from './sessions'
import { open, seal } from './secretBox'
import { generateSecret, isReplayedTotp, otpauthUri, verifyTotp } from './totp'

// ---------------------------------------------------------------- freno por cuenta
//
// `platform.users.failed_logins/locked_until`: contraseña y segundo factor comparten el mismo contador.
// 5 fallos libres; del sexto en adelante bloquea 60 s, 2 min, 4 min… tope 60 min (misma escalera que
// el login de restaurantes, `lockMsFor`). Una cuenta del proveedor no tiene compañeros que se equivoquen
// de dedo: el tope largo es a propósito. No hay decaimiento por tiempo (la tabla no guarda el último fallo).

export const FREE_FAILS = 5
const BASE_LOCK_MS = 60_000
const MAX_LOCK_MS = 60 * 60_000

const invalidCredentials = () => new DomainError(401, 'invalid_credentials', 'Correo o contraseña incorrectos')
const invalidCode = () => new DomainError(400, 'invalid_code', 'Código incorrecto. Revisa que la hora de tu teléfono sea automática e inténtalo de nuevo.')
const codeAlreadyUsed = () => new DomainError(400, 'code_already_used', 'Ese código ya se usó. Espera el siguiente en tu app e inténtalo de nuevo.')
const accountLocked = (retryAfterMs: number) =>
  new DomainError(429, 'account_locked', `Demasiados intentos fallidos. Vuelve a intentarlo en ${Math.ceil(retryAfterMs / 60_000)} min.`, { retryAfterMs })

const lockRemainingMs = (u: Pick<PlatformUser, 'lockedUntil'>, now: Date) => Math.max(0, (u.lockedUntil?.getTime() ?? 0) - now.getTime())

async function lockUserRow(tx: Tx, userId: string): Promise<PlatformUser> {
  const [u] = await tx.select().from(platformUsers).where(eq(platformUsers.id, userId)).for('update')
  if (!u) throw new DomainError(401, 'platform_unauthenticated', 'Inicia sesión')
  return u
}

/** Suma un fallo; devuelve cuánto bloquea (0 si todavía está dentro de los libres) */
async function recordFailure(tx: Tx, u: PlatformUser, now: Date): Promise<number> {
  const fails = u.failedLogins + 1
  const lockMs = lockMsFor(fails, FREE_FAILS + 1, BASE_LOCK_MS, MAX_LOCK_MS)
  await tx
    .update(platformUsers)
    .set({ failedLogins: fails, lockedUntil: lockMs ? new Date(now.getTime() + lockMs) : null })
    .where(eq(platformUsers.id, u.id))
  return lockMs
}

const clearFailures = (tx: Tx, userId: string) => tx.update(platformUsers).set({ failedLogins: 0, lockedUntil: null }).where(eq(platformUsers.id, userId))

/** `replay`: el código era válido pero ya se había usado; no es un intento de adivinar, así que no suma al freno */
type Outcome<T> = { ok: true; value: T } | { ok: false; replay?: boolean }

/**
 * Corre un intento de segundo factor bajo bloqueo de fila: si la cuenta está frenada ni lo intenta; si falla
 * (`{ ok: false }`) suma al freno y COMMIT antes de lanzar (un rollback borraría el fallo y el freno no frenaría).
 */
async function withFactorBrake<T>(ctx: SessionCtx, now: Date, fn: (tx: Tx, user: PlatformUser) => Promise<Outcome<T>>): Promise<T> {
  type Result = { ok: false; error: DomainError } | { ok: true; value: T }
  const result = await usePlatformDb().transaction(async (tx): Promise<Result> => {
    const user = await lockUserRow(tx, ctx.user.id)
    if (!user.active) return { ok: false, error: new DomainError(401, 'platform_unauthenticated', 'Inicia sesión') }
    const left = lockRemainingMs(user, now)
    if (left > 0) return { ok: false, error: accountLocked(left) }
    const r = await fn(tx, user)
    if (r.ok) return r
    if (r.replay) return { ok: false, error: codeAlreadyUsed() }
    const lockMs = await recordFailure(tx, user, now)
    return { ok: false, error: lockMs ? accountLocked(lockMs) : invalidCode() }
  })
  if (!result.ok) throw result.error
  return result.value
}

// ---------------------------------------------------------------- paso 1: contraseña

export interface LoginResult {
  token: string
  next: 'enroll' | 'verify'
}

export async function loginWithPassword(email: string, password: string, meta: SessionMeta = {}, now = new Date()): Promise<LoginResult> {
  const db = usePlatformDb()
  const [user] = await db.select().from(platformUsers).where(eq(platformUsers.email, email.trim().toLowerCase()))
  // Un único 401 para cuenta inexistente, inactiva, bloqueada o contraseña mala: ni el código ni el texto ni el
  // gasto de scrypt distinguen, así que un 429 no confirma que el correo es del panel (ASVS V2.2). El bloqueo
  // se ve en el CLI y en el rastro; el 429 queda solo para el segundo factor, que ya exige haber pasado la contraseña.
  if (!user || !user.active) {
    await verifyPassword(password, DUMMY_HASH)
    throw invalidCredentials()
  }
  const passwordOk = await verifyPassword(password, user.passwordHash)
  if (lockRemainingMs(user, now) > 0) throw invalidCredentials()

  if (!passwordOk) {
    await db.transaction(async (tx) => recordFailure(tx, await lockUserRow(tx, user.id), now))
    throw invalidCredentials()
  }

  return db.transaction(async (tx) => {
    const locked = await lockUserRow(tx, user.id)
    // Con 2FA activo el contador solo se limpia al completarlo: si acertar la contraseña lo reiniciara,
    // quien la conozca podría adivinar el TOTP (1 de 10^6) en rondas de 5 intentos sin que el freno actúe.
    const enrolled = !!locked.totpConfirmedAt
    await tx
      .update(platformUsers)
      .set({ lastLoginAt: now, ...(enrolled ? {} : { failedLogins: 0, lockedUntil: null }) })
      .where(eq(platformUsers.id, user.id))
    const { token } = await createSession(user.id, meta, now, tx)
    await audit(tx, { actorId: user.id, action: 'platform.login', detail: { ip: meta.ip ?? null } })
    return { token, next: enrolled ? 'verify' : 'enroll' } as const
  })
}

// ---------------------------------------------------------------- paso 2: enrolamiento del TOTP

const alreadyEnrolled = () => conflict('already_enrolled', 'Esta cuenta ya tiene la verificación en dos pasos configurada')

/** Solo sin 2FA confirmado. El secreto se devuelve aquí y en ningún otro lado (entrada manual del código). */
export async function startEnrollment(ctx: SessionCtx): Promise<{ otpauthUri: string; secret: string }> {
  return usePlatformDb().transaction(async (tx) => {
    const user = await lockUserRow(tx, ctx.user.id)
    if (user.totpConfirmedAt) throw alreadyEnrolled()
    const secret = generateSecret()
    await tx.update(platformUsers).set({ totpSecretEnc: seal(secret) }).where(eq(platformUsers.id, user.id))
    return { otpauthUri: otpauthUri(user.email, secret), secret }
  })
}

/** Confirma con un código del secreto pendiente; devuelve los códigos de recuperación UNA vez y el token con MFA */
export async function confirmEnrollment(ctx: SessionCtx, code: string, now = new Date()): Promise<{ recoveryCodes: string[]; token: string }> {
  return withFactorBrake<{ recoveryCodes: string[]; token: string }>(ctx, now, async (tx, user) => {
    if (user.totpConfirmedAt) throw alreadyEnrolled()
    if (!user.totpSecretEnc) throw new DomainError(400, 'no_pending_enrollment', 'Primero genera el código QR de la verificación en dos pasos')
    const step = verifyTotp(open(user.totpSecretEnc), code, now.getTime(), null)
    if (step === null) return { ok: false }
    const { plain, hashes } = generateRecoveryCodes()
    await tx
      .update(platformUsers)
      .set({ totpConfirmedAt: now, totpLastStep: step, recoveryCodes: hashes, failedLogins: 0, lockedUntil: null })
      .where(eq(platformUsers.id, user.id))
    await audit(tx, { actorId: user.id, action: 'platform.2fa_enrolled' })
    const token = await markMfaTx(tx, ctx.session.id, now)
    return { ok: true, value: { recoveryCodes: plain, token } }
  })
}

// ---------------------------------------------------------------- paso 2 (cuentas ya enroladas): verificar

export type SecondFactor = { code: string; recoveryCode?: undefined } | { recoveryCode: string; code?: undefined }

export async function verifySecondFactor(ctx: SessionCtx, factor: SecondFactor, now = new Date()): Promise<{ token: string }> {
  return withFactorBrake<{ token: string }>(ctx, now, async (tx, user) => {
    if (!user.totpConfirmedAt || !user.totpSecretEnc) {
      throw conflict('not_enrolled', 'Esta cuenta todavía no tiene la verificación en dos pasos configurada')
    }
    if (factor.code !== undefined) {
      // lastStep: el mismo código (o uno anterior) no sirve dos veces
      const step = verifyTotp(open(user.totpSecretEnc), factor.code, now.getTime(), user.totpLastStep)
      if (step === null) return { ok: false, replay: isReplayedTotp(open(user.totpSecretEnc), factor.code, now.getTime(), user.totpLastStep) }
      await tx.update(platformUsers).set({ totpLastStep: step, failedLogins: 0, lockedUntil: null }).where(eq(platformUsers.id, user.id))
    } else {
      const rest = consumeRecoveryCode(user.recoveryCodes, factor.recoveryCode)
      if (!rest) return { ok: false }
      await tx.update(platformUsers).set({ recoveryCodes: rest, failedLogins: 0, lockedUntil: null }).where(eq(platformUsers.id, user.id))
      await audit(tx, { actorId: user.id, action: 'platform.recovery_code_used', detail: { remaining: rest.length } })
    }
    return { ok: true, value: { token: await markMfaTx(tx, ctx.session.id, now) } }
  })
}
