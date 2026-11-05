import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

// AES-256-GCM para el secreto TOTP en reposo. Formato v1:iv_b64:tag_b64:ct_b64 (el prefijo deja rotar el formato).

function loadKey(): Buffer {
  // En Nitro la llave viene de runtimeConfig; en scripts y tests, del entorno.
  const fromConfig = typeof useRuntimeConfig === 'function' ? (useRuntimeConfig().platformSecretKey as string | undefined) : undefined
  const raw = fromConfig || process.env.NUXT_PLATFORM_SECRET_KEY
  if (!raw) throw new Error('Falta NUXT_PLATFORM_SECRET_KEY (32 bytes en base64: openssl rand -base64 32)')
  const key = Buffer.from(raw, 'base64')
  if (key.length !== 32) throw new Error(`NUXT_PLATFORM_SECRET_KEY debe medir 32 bytes en base64 (mide ${key.length})`)
  return key
}

export function seal(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', loadKey(), iv)
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${ct.toString('base64')}`
}

/** Lanza si el formato, la llave o el tag no cuadran: un valor alterado nunca se devuelve a medias */
export function open(box: string): string {
  const [v, iv, tag, ct] = box.split(':')
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Formato de secreto cifrado no reconocido')
  const decipher = createDecipheriv('aes-256-gcm', loadKey(), Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(ct, 'base64')), decipher.final()]).toString('utf8')
}
