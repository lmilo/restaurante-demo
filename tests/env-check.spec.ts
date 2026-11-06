import { describe, expect, it } from 'vitest'
import { formatEnvProblems, REQUIRED_PRODUCTION_ENV, validateProductionEnv } from '../server/utils/envCheck'

const valid = {
  DATABASE_URL: 'postgresql://app:x@host/db',
  DATABASE_URL_PLATFORM: 'postgresql://platform:x@host/db',
  NUXT_SESSION_PASSWORD: 'a'.repeat(32),
  NUXT_PLATFORM_SECRET_KEY: Buffer.alloc(32, 1).toString('base64'),
  NUXT_TRUSTED_PROXY_HOPS: '1',
  NUXT_S3_ENDPOINT: 'https://acct.r2.cloudflarestorage.com',
  NUXT_S3_BUCKET: 'logos',
  NUXT_S3_ACCESS_KEY_ID: 'id',
  NUXT_S3_SECRET_ACCESS_KEY: 'sk',
  NUXT_PUBLIC_SITE_URL: 'https://otraronda.co'
}

describe('validateProductionEnv', () => {
  it('con todo configurado no reporta nada', () => {
    expect(validateProductionEnv(valid)).toEqual([])
  })

  it('un entorno vacío nombra todas las variables', () => {
    expect(validateProductionEnv({}).map((p) => p.name).sort()).toEqual([...REQUIRED_PRODUCTION_ENV].sort())
  })

  it.each([
    ['NUXT_SESSION_PASSWORD', 'corta'],
    ['NUXT_PLATFORM_SECRET_KEY', Buffer.alloc(16, 1).toString('base64')],
    ['NUXT_TRUSTED_PROXY_HOPS', '0'],
    ['DATABASE_URL', 'mysql://x'],
    ['NUXT_PUBLIC_SITE_URL', 'http://otraronda.co']
  ])('rechaza %s inválida', (name, bad) => {
    expect(validateProductionEnv({ ...valid, [name]: bad }).map((p) => p.name)).toEqual([name])
  })

  it('el mensaje nombra las variables y no imprime valores', () => {
    const secret = 'secreto-que-no-debe-salir'
    const msg = formatEnvProblems(validateProductionEnv({ ...valid, NUXT_SESSION_PASSWORD: secret, DATABASE_URL: '' }))
    expect(msg).toContain('NUXT_SESSION_PASSWORD')
    expect(msg).toContain('DATABASE_URL: falta')
    expect(msg).not.toContain(secret)
  })
})
