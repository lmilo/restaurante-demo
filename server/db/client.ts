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

export async function closeDb() {
  await _sql?.end()
  _sql = null
  _db = null
}

export { schema }
