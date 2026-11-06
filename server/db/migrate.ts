import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'
import { connectionString } from './client'

/** Migraciones con el rol dueño; la app nunca corre DDL. */
export async function runMigrations(url: string, onNotice: (message: string) => void = () => {}) {
  const sql = postgres(url, { max: 1, onnotice: (n) => onNotice(String(n.message)) })
  try {
    await migrate(drizzle(sql), { migrationsFolder: new URL('./migrations', import.meta.url).pathname })
  } finally {
    await sql.end()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // En el CLI los NOTICE sí se imprimen: la 0016 informa en qué bares puso brand.kit y hay que verlo en el log del workflow
  await runMigrations(connectionString('DATABASE_URL_OWNER'), (m) => console.log(`NOTICE: ${m}`))
  console.log('Migraciones aplicadas')
}
