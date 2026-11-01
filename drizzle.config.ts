import { defineConfig } from 'drizzle-kit'

// drizzle-kit corre con el rol dueño: la app nunca tiene permisos de DDL
export default defineConfig({
  schema: './server/db/schema.ts',
  out: './server/db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL_OWNER!
  },
  verbose: true,
  strict: true
})
