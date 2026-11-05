// Pone al día los roles de desarrollo en un volumen de Postgres que ya existía (docker/postgres-init.sql
// solo corre con volúmenes nuevos). Idempotente. Solo contra la base local: aborta con cualquier otro host.
//
//   pnpm db:dev-roles      (después de `pnpm db:migrate`, que crea el rol como NOLOGIN)
import postgres from 'postgres'

const url = process.env.DATABASE_URL_OWNER
if (!url) {
  console.error('Falta DATABASE_URL_OWNER en el entorno.')
  process.exit(1)
}
const host = new URL(url).hostname
if (host !== '127.0.0.1' && host !== 'localhost') {
  console.error(`Abortado: db:dev-roles solo corre contra la base local (host "${host}").`)
  process.exit(1)
}

const sql = postgres(url, { max: 1, onnotice: () => {} })
try {
  const [role] = await sql`select 1 as ok from pg_roles where rolname = 'restaurante_platform'`
  if (!role) throw new Error('El rol restaurante_platform no existe: corre `pnpm db:migrate` primero.')
  // La clave es solo de desarrollo (la misma de docker/postgres-init.sql); DDL no admite parámetros
  await sql.unsafe(`ALTER ROLE restaurante_platform LOGIN PASSWORD 'restaurante_platform_dev'`)
  await sql.unsafe('GRANT CONNECT ON DATABASE restaurante, restaurante_test TO restaurante_platform')
  console.log('restaurante_platform listo para conectarse (LOGIN + CONNECT a restaurante y restaurante_test).')
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
} finally {
  await sql.end()
}
