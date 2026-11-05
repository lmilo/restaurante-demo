import { eq } from 'drizzle-orm'
import { usePlatformDb } from '../../db/client'
import { platformUsers } from '../../db/schema'
import { conflict, DomainError, notFound } from '../errors'
import { audit } from './audit'
import { assertPasswordPolicy, hashPassword } from './password'
import { revokeAllForUser } from './sessions'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const normalize = (email: string) => email.trim().toLowerCase()

async function findByEmail(email: string) {
  const [u] = await usePlatformDb().select().from(platformUsers).where(eq(platformUsers.email, normalize(email)))
  if (!u) throw notFound('Usuario')
  return u
}

/** El primer ingreso web enrola el 2FA: aquí solo se crea la cuenta con su contraseña */
export async function createPlatformUser(input: { email: string; name: string; password: string }) {
  const email = normalize(input.email)
  const name = input.name.trim()
  if (!EMAIL.test(email)) throw new DomainError(400, 'invalid_email', 'El correo no es válido')
  if (!name) throw new DomainError(400, 'invalid_name', 'El nombre es obligatorio')
  assertPasswordPolicy(input.password)
  const passwordHash = await hashPassword(input.password)
  const db = usePlatformDb()
  return db.transaction(async (tx) => {
    const [dup] = await tx.select({ id: platformUsers.id }).from(platformUsers).where(eq(platformUsers.email, email))
    if (dup) throw conflict('user_exists', 'Ya existe un usuario con ese correo')
    const [u] = await tx.insert(platformUsers).values({ email, name, passwordHash }).returning({ id: platformUsers.id })
    await audit(tx, { actorId: null, action: 'platform.user_created', detail: { userId: u!.id, email } })
    return { id: u!.id, email, name }
  })
}

/** Recuperación de quien perdió el teléfono y los códigos: borra el 2FA, limpia el freno y cierra sus sesiones */
export async function resetTwoFactor(email: string) {
  const user = await findByEmail(email)
  await usePlatformDb().transaction(async (tx) => {
    await tx
      .update(platformUsers)
      .set({ totpSecretEnc: null, totpConfirmedAt: null, totpLastStep: null, recoveryCodes: [], failedLogins: 0, lockedUntil: null })
      .where(eq(platformUsers.id, user.id))
    await revokeAllForUser(user.id, new Date(), tx)
    await audit(tx, { actorId: null, action: 'platform.2fa_reset', detail: { userId: user.id, email: user.email } })
  })
}

export async function setActive(email: string, active: boolean) {
  const user = await findByEmail(email)
  await usePlatformDb().transaction(async (tx) => {
    await tx.update(platformUsers).set({ active }).where(eq(platformUsers.id, user.id))
    if (!active) await revokeAllForUser(user.id, new Date(), tx)
    await audit(tx, { actorId: null, action: active ? 'platform.user_enabled' : 'platform.user_disabled', detail: { userId: user.id, email: user.email } })
  })
}
