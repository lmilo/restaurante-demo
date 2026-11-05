import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

/**
 * Cliente de la app: se conecta con DATABASE_URL (rol restringido, sujeto a RLS).
 * Se crea perezosamente para que importar el módulo no abra conexiones.
 * Lo comparten Nitro, los scripts de CLI y los tests.
 */
export type Db = ReturnType<typeof drizzle<typeof schema>>
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

let _db: Db | null = null
let _sql: ReturnType<typeof postgres> | null = null

export function connectionString(name = 'DATABASE_URL'): string {
  const url = process.env[name]
  if (!url) throw new Error(`Falta ${name} en el entorno`)
  return url
}

export function useDb(): Db {
  if (!_db) {
    _sql = postgres(connectionString(), { max: 10, onnotice: () => {} })
    _db = drizzle(_sql, { schema })
  }
  return _db
}

let _platformDb: Db | null = null
let _platformSql: ReturnType<typeof postgres> | null = null

/**
 * Cliente del panel de proveedor: DATABASE_URL_PLATFORM (rol restaurante_platform, también sujeto a RLS
 * por tenant, con acceso al schema `platform`). Pool aparte y pequeño. Solo lo importan server/api/platform,
 * server/domain/platform, server/db y scripts (lo vigila un test): la app de los restaurantes nunca lo toca.
 */
export function usePlatformDb(): Db {
  if (!_platformDb) {
    _platformSql = postgres(connectionString('DATABASE_URL_PLATFORM'), { max: 5, onnotice: () => {} })
    _platformDb = drizzle(_platformSql, { schema })
  }
  return _platformDb
}

export type PlatformDb = Db

export async function closeDb() {
  const sqls = [_sql, _platformSql]
  _sql = _platformSql = null
  _db = _platformDb = null
  await Promise.all(sqls.map((s) => s?.end()))
}

export { schema }
