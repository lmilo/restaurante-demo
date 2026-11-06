import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

// RFC 6238 (TOTP) sobre RFC 4226 (HOTP), SHA-1, 6 dígitos, paso de 30 s: lo que entienden todas las apps de autenticación.

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export const STEP_SECONDS = 30
export const WINDOW = 1

export function base32Encode(buf: Buffer): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of buf) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]/g, '')
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const ch of clean) {
    const idx = B32.indexOf(ch)
    if (idx < 0) throw new Error('Base32 inválido')
    value = ((value << 5) | idx) & 0xffff
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

export const generateSecret = () => base32Encode(randomBytes(20))

/** Núcleo HOTP (RFC 4226 §5.3); los vectores del RFC 6238 usan 8 dígitos */
export function hotp(key: Buffer, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(counter))
  const hmac = createHmac('sha1', key).update(msg).digest()
  const offset = hmac[hmac.length - 1]! & 0x0f
  const bin = hmac.readUInt32BE(offset) & 0x7fffffff
  return String(bin % 10 ** digits).padStart(digits, '0')
}

export const stepOf = (nowMs: number) => Math.floor(nowMs / 1000 / STEP_SECONDS)

/** Código de 6 dígitos para el instante `nowMs` (lo usan los tests; el servidor solo verifica) */
export const totpAt = (secret: string, nowMs = Date.now()) => hotp(base32Decode(secret), stepOf(nowMs))

/**
 * Devuelve el step aceptado o null. Acepta ±1 paso (relojes desfasados) y RECHAZA steps <= lastStep:
 * un código ya usado, o uno anterior, no sirve de nuevo aunque siga dentro de la ventana.
 */
export function verifyTotp(secret: string, code: string, nowMs = Date.now(), lastStep: number | null = null): number | null {
  if (!/^\d{6}$/.test(code)) return null
  const key = base32Decode(secret)
  const given = Buffer.from(code)
  const current = stepOf(nowMs)
  for (let step = current - WINDOW; step <= current + WINDOW; step++) {
    if (lastStep !== null && step <= lastStep) continue
    if (timingSafeEqual(Buffer.from(hotp(key, step)), given)) return step
  }
  return null
}

/** True si `code` es de un step ya consumido (<= lastStep) dentro de la ventana: un reuso, no un código equivocado */
export function isReplayedTotp(secret: string, code: string, nowMs: number, lastStep: number | null): boolean {
  if (lastStep === null || !/^\d{6}$/.test(code)) return false
  const key = base32Decode(secret)
  const given = Buffer.from(code)
  const current = stepOf(nowMs)
  for (let step = current - WINDOW; step <= Math.min(current + WINDOW, lastStep); step++) {
    if (timingSafeEqual(Buffer.from(hotp(key, step)), given)) return true
  }
  return false
}

export function otpauthUri(email: string, secret: string): string {
  const issuer = encodeURIComponent('Otra Ronda')
  return `otpauth://totp/${issuer}:${encodeURIComponent(email)}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`
}
