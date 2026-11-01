import { sql } from 'drizzle-orm'
import type { H3Event } from 'h3'
import type { DomainEvent } from '../../shared/types'
import { withTenant } from '../db/tenant'
import { eventsAfter } from '../domain/events'
import { subscribe } from './hub'

const HEARTBEAT_MS = 20_000

/**
 * Abre un stream SSE para los canales pedidos.
 *
 * - Con `after` (o cabecera Last-Event-ID) primero reenvía lo perdido desde la
 *   tabla y luego sigue en vivo, sin duplicados ni huecos: se suscribe antes de
 *   consultar y descarta todo seq ya enviado.
 * - Sin `after` arranca en vivo desde el seq actual; el evento `ready` trae ese
 *   seq para que el cliente cargue el estado y guarde su punto de partida.
 * - Cada `data` es un DomainEvent en JSON; `id` es el seq. Heartbeat `ping` cada 20 s.
 */
export async function streamEvents(event: H3Event, tenantId: string, channels: string[], after?: number) {
  const stream = createEventStream(event)
  let lastSent = Number.POSITIVE_INFINITY
  let replaying = true
  const buffer: DomainEvent[] = []

  const push = (e: DomainEvent) => {
    if (e.seq <= lastSent) return
    lastSent = e.seq
    void stream.push({ id: String(e.seq), data: JSON.stringify(e) })
  }
  const unsubscribe = subscribe({ tenantId, channels, send: (e) => (replaying ? buffer.push(e) : push(e)) })
  const heartbeat = setInterval(() => {
    void stream.push({ event: 'ping', data: JSON.stringify({ at: new Date().toISOString() }) })
  }, HEARTBEAT_MS)
  stream.onClosed(async () => {
    clearInterval(heartbeat)
    unsubscribe()
    await stream.close()
  })

  void (async () => {
    try {
      const current = await withTenant(tenantId, async ({ tx }) => {
        const rows = await tx.execute<{ value: string }>(sql`select value from counters where name = 'events'`)
        return Number(rows[0]?.value ?? 0)
      })
      if (after === undefined || after >= current) {
        lastSent = after !== undefined ? Math.min(after, current) : current
      } else {
        lastSent = after
        let cursor = after
        for (;;) {
          const page = await withTenant(tenantId, (ctx) => eventsAfter(ctx, cursor, channels))
          for (const e of page.events) push(e)
          cursor = page.lastSeq
          if (!page.hasMore) break
        }
        lastSent = Math.max(lastSent, cursor)
      }
      replaying = false
      for (const e of buffer.splice(0)) push(e)
      await stream.push({ event: 'ready', data: JSON.stringify({ lastSeq: lastSent, channels }) })
    } catch (err) {
      console.error('[sse] error en replay', err)
      await stream.close()
    }
  })()

  return stream.send()
}

/** Canales que puede escuchar cada rol */
export function allowedChannel(role: string, channel: string) {
  if (channel === 'cashier' || channel === 'dashboard') return role === 'admin' || role === 'cajero'
  return channel === 'waiter' || channel === 'menu' || channel === 'kitchen' || /^kitchen:[0-9a-f-]{36}$/.test(channel)
}
