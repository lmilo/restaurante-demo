import { existsSync } from 'node:fs'
import { defineConfig } from 'vitest/config'

/**
 * Los tests corren contra una base aparte (restaurante_test):
 * - global-setup aplica las migraciones con el rol dueño.
 * - los tests se conectan con el rol restringido de la app, igual que Nitro,
 *   para que RLS se pruebe de verdad.
 */
if (existsSync('.env')) process.loadEnvFile('.env')
const env = process.env

export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts'],
    environment: 'node',
    globalSetup: ['tests/global-setup.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    env: {
      DATABASE_URL: env.DATABASE_URL_TEST ?? '',
      DATABASE_URL_PLATFORM: env.DATABASE_URL_TEST_PLATFORM ?? '',
      DATABASE_URL_TEST_OWNER: env.DATABASE_URL_TEST_OWNER ?? '',
      // Llave fija SOLO para tests (32 bytes en base64); nunca la del .env
      NUXT_PLATFORM_SECRET_KEY: Buffer.alloc(32, 7).toString('base64')
    }
  }
})
