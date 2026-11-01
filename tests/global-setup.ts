import { runMigrations } from '../server/db/migrate'

export default async function setup() {
  const owner = process.env.DATABASE_URL_TEST_OWNER
  if (!owner) throw new Error('Falta DATABASE_URL_TEST_OWNER (ver .env.example)')
  await runMigrations(owner)
}
