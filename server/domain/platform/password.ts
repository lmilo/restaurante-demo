import { randomBytes, scrypt, scryptSync, timingSafeEqual, type ScryptOptions } from 'node:crypto'
import { DomainError } from '../errors'

// scrypt de node, sin dependencias nativas. N=2^15, r=8 usa ~32 MB por hash: por eso maxmem es explícito
// (el tope por defecto de node, 32 MB, rechazaría estos parámetros).
const N = 2 ** 15
const R = 8
const P = 1
const KEYLEN = 64
const SALT_BYTES = 16
export const MIN_PASSWORD_LENGTH = 12

const maxmem = (n: number, r: number) => 128 * n * r * 2

const run = (password: string, salt: Buffer, n: number, r: number, p: number, keylen: number) =>
  new Promise<Buffer>((resolve, reject) => {
    const opts: ScryptOptions = { N: n, r, p, maxmem: maxmem(n, r) }
    scrypt(password.normalize('NFKC'), salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key)))
  })

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES)
  const key = await run(password, salt, N, R, P, KEYLEN)
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`
}

/** `false` ante cualquier formato roto: nunca lanza por un hash corrupto */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const [n, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])]
  if (![n, r, p].every((v) => Number.isInteger(v) && v > 0) || n > 2 ** 20) return false
  const salt = Buffer.from(parts[4]!, 'base64')
  const expected = Buffer.from(parts[5]!, 'base64')
  if (!salt.length || !expected.length) return false
  const actual = await run(password, salt, n, r, p, expected.length)
  return timingSafeEqual(actual, expected)
}

/** Hash de relleno: un correo inexistente gasta el mismo scrypt que uno real (sin pista por tiempo de respuesta) */
export const DUMMY_HASH = (() => {
  const salt = randomBytes(SALT_BYTES)
  const key = scryptSync('dummy-password-not-used', salt, KEYLEN, { N, r: R, p: P, maxmem: maxmem(N, R) })
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`
})()

export function assertPasswordPolicy(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new DomainError(400, 'weak_password', `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`)
  }
}
