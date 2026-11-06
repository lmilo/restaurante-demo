import { sql } from 'drizzle-orm'
import { useDb } from '../db/client'
import { checkListener } from '../realtime/listener'
import { subscriberCount } from '../realtime/hub'

/** Tope para que un health check no se cuelgue si la base no contesta (Render reintenta por su cuenta) */
const DB_TIMEOUT_MS = 3000

async function dbUp(): Promise<boolean> {
  try {
    await Promise.race([useDb().execute(sql`select 1`), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), DB_TIMEOUT_MS))])
    return true
  } catch {
    return false
  }
}

/**
 * Público: solo estado (sin sesión no publica sseSubscribers). No publica configuración (modo demo, versiones).
 * 503 si cae la base o el listener de LISTEN/NOTIFY: sin él el tiempo real (barra, cocina, mesera) se queda mudo.
 */
export default defineEventHandler(async (event) => {
  const [db, listener] = await Promise.all([dbUp(), checkListener()])
  const status = { db: db ? 'ok' : 'down', listener: listener ? 'ok' : 'down' }
  if (!db || !listener) {
    setResponseStatus(event, 503)
    return { ok: false, ...status }
  }
  // El conteo de conexiones es de operación: solo con sesión
  const session = await getUserSession(event)
  return session.user ? { ok: true, sseSubscribers: subscriberCount(), ...status } : { ok: true, ...status }
})
