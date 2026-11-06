import { and, eq } from 'drizzle-orm'
import postgres from 'postgres'
import type { DomainEvent } from '../../shared/types'
import { orderEvents } from '../db/schema'
import { NOTIFY_CHANNEL, withTenant } from '../db/tenant'
import { toDomainEvent } from '../domain/events'
import { logger } from '../utils/logger'
import { publish } from './hub'

const log = logger.child({ scope: 'realtime' })

/**
 * LISTEN en una conexión directa (no pooled: LISTEN no funciona detrás de
 * pgBouncer en modo transacción). postgres.js reconecta y vuelve a escuchar solo.
 */
const g = globalThis as unknown as { __rdListener?: Promise<void>; __rdListenerSql?: ReturnType<typeof postgres>; __rdListenerState?: ListenerState }

export type ListenerState = 'idle' | 'listening' | 'down'

/** idle = nunca arrancó; listening = suscrito; down = falló al arrancar o el ping a su conexión falló */
export function listenerState(): ListenerState {
  return g.__rdListenerState ?? 'idle'
}

/** Comprueba de verdad la conexión del listener (no solo la bandera) con un tope de 2 s */
export async function checkListener(): Promise<boolean> {
  if (listenerState() !== 'listening' || !g.__rdListenerSql) return false
  try {
    await Promise.race([g.__rdListenerSql`select 1`, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2000))])
    return true
  } catch {
    g.__rdListenerState = 'down'
    return false
  }
}

export function startListener() {
  if (g.__rdListener) return g.__rdListener
  const url = process.env.DATABASE_URL_LISTEN || process.env.DATABASE_URL
  if (!url) throw new Error('Falta DATABASE_URL para el listener de eventos')
  const sql = postgres(url, { max: 1, onnotice: () => {} })
  g.__rdListenerSql = sql
  g.__rdListener = sql
    .listen(
      NOTIFY_CHANNEL,
      (raw) => {
        void handle(raw).catch((err) => log.error('error procesando notificación', { err }))
      },
      // postgres.js lo llama otra vez tras cada reconexión: así un corte de red se recupera solo
      () => {
        g.__rdListenerState = 'listening'
      }
    )
    .then(() => log.info('escuchando', { channel: NOTIFY_CHANNEL }))
    .catch((err) => {
      g.__rdListenerState = 'down'
      throw err
    })
  return g.__rdListener
}

async function handle(raw: string) {
  const msg = JSON.parse(raw) as { t: string; e?: DomainEvent; s?: number }
  if (msg.e) return publish(msg.t, msg.e)
  // Payload grande: NOTIFY trae solo (tenant, seq) y el evento se lee de la tabla
  const event = await withTenant(msg.t, async ({ tx }) => {
    const [row] = await tx.select().from(orderEvents).where(and(eq(orderEvents.seq, msg.s!)))
    return row ? toDomainEvent(row) : null
  })
  if (event) publish(msg.t, event)
}
