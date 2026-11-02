import { sql } from 'drizzle-orm'
import { useDb } from '../db/client'
import { subscriberCount } from '../realtime/hub'

/** Público: solo estado (sin sesión no publica sseSubscribers). No publica configuración (modo demo, versiones) */
export default defineEventHandler(async (event) => {
  await useDb().execute(sql`select 1`)
  // El conteo de conexiones es de operación: solo con sesión
  const session = await getUserSession(event)
  return session.user ? { ok: true, sseSubscribers: subscriberCount() } : { ok: true }
})
