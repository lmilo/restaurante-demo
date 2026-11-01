import { and, eq } from 'drizzle-orm'
import postgres from 'postgres'
import type { DomainEvent } from '../../shared/types'
import { orderEvents } from '../db/schema'
import { NOTIFY_CHANNEL, withTenant } from '../db/tenant'
import { toDomainEvent } from '../domain/events'
import { publish } from './hub'

/**
 * LISTEN en una conexión directa (no pooled: LISTEN no funciona detrás de
 * pgBouncer en modo transacción). postgres.js reconecta y vuelve a escuchar solo.
 */
const g = globalThis as unknown as { __rdListener?: Promise<void> }

export function startListener() {
  if (g.__rdListener) return g.__rdListener
  const url = process.env.DATABASE_URL_LISTEN || process.env.DATABASE_URL
  if (!url) throw new Error('Falta DATABASE_URL para el listener de eventos')
  const sql = postgres(url, { max: 1, onnotice: () => {} })
  g.__rdListener = sql
    .listen(NOTIFY_CHANNEL, (raw) => {
      void handle(raw).catch((err) => console.error('[realtime] error procesando notificación', err))
    })
    .then(() => console.log('[realtime] escuchando', NOTIFY_CHANNEL))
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
