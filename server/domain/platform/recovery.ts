import { createHash, randomInt } from 'node:crypto'

// Sin 0/o/1/i/l: el código se copia a mano desde un papel
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
export const RECOVERY_COUNT = 8

const hashCode = (code: string) => createHash('sha256').update(code).digest('hex')
const pick = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')

/** Tolera mayúsculas, espacios y un guion faltante al teclear */
export function normalizeRecoveryCode(input: string): string {
  const c = input.toLowerCase().replace(/[\s-]/g, '')
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : input.toLowerCase().trim()
}

/** `plain` se muestra una sola vez; en BD solo van los sha256 */
export function generateRecoveryCodes(count = RECOVERY_COUNT): { plain: string[]; hashes: string[] } {
  const plain = Array.from({ length: count }, () => `${pick()}-${pick()}`)
  return { plain, hashes: plain.map(hashCode) }
}

/** Devuelve la lista sin el código usado, o null si no está. El llamador la guarda bajo bloqueo de fila. */
export function consumeRecoveryCode(hashes: string[], input: string): string[] | null {
  const h = hashCode(normalizeRecoveryCode(input))
  const i = hashes.indexOf(h)
  return i < 0 ? null : hashes.filter((_, j) => j !== i)
}
