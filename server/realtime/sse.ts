import { sql } from 'drizzle-orm'
import type { H3Event } from 'h3'
import type { DomainEvent } from '../../shared/types'
import { withTenant } from '../db/tenant'
import { DomainError } from '../domain/errors'
import { eventsAfter, toPublicEvent } from '../domain/events'
import { logger } from '../utils/logger'
import { subscribe } from './hub'

const HEARTBEAT_MS = 20_000
/** El stream público (QR) solo recupera los últimos N eventos; más atrás, arranca en vivo */
export const PUBLIC_REPLAY_MAX = 200

/** Topes de conexiones abiertas por instancia (las cuenta acquireStreamSlots) */
export const STREAM_LIMITS = {
  global: 5000,
  // Generoso: los clientes de un restaurante comparten la IP del wifi
  publicPerIp: 20,
  publicPerTenant: 300,
  staffPerUser: 12
} as const

const g = globalThis as unknown as { __rdStreamSlots?: Map<string, number> }
const slots = (g.__rdStreamSlots ??= new Map<string, number>())

/**
 * Reserva un cupo en cada llave o lanza 429 sin reservar ninguno. Devuelve la
 * función que los libera (una sola vez).
 */
export function acquireStreamSlots(keys: { key: string; max: number }[]) {
  const all = [{ key: 'global', max: STREAM_LIMITS.global }, ...keys]
  const full = all.find((k) => (slots.get(k.key) ?? 0) >= k.max)
  if (full) throw new DomainError(429, 'too_many_streams', 'Demasiadas conexiones en vivo abiertas', { retryAfterSeconds: 30 })
  for (const k of all) slots.set(k.key, (slots.get(k.key) ?? 0) + 1)
  let released = false
  return () => {
    if (released) return
    released = true
    for (const k of all) {
      const n = (slots.get(k.key) ?? 1) - 1
      if (n <= 0) slots.delete(k.key)
      else slots.set(k.key, n)
    }
  }
}

export interface StreamOptions {
  /** `public`: replay acotado y eventos proyectados sin actor ni datos internos */
  audience: 'staff' | 'public'
  /** Llaves de cupo además del tope global */
  limits: { key: string; max: number }[]
}

/** Last-Event-ID (reconexión nativa de EventSource) gana sobre `after` */
export function resumeFrom(event: H3Event, after?: number): number | undefined {
  const lastEventId = getHeader(event, 'last-event-id')
  return lastEventId && /^\d{1,15}$/.test(lastEventId) ? Number(lastEventId) : after
}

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
export async function streamEvents(event: H3Event, tenantId: string, channels: string[], after: number | undefined, opts: StreamOptions) {
  const release = acquireStreamSlots(opts.limits)
  const project = opts.audience === 'public' ? toPublicEvent : (e: DomainEvent) => e
  const stream = createEventStream(event)
  let lastSent = Number.POSITIVE_INFINITY
  let replaying = true
  const buffer: DomainEvent[] = []

  const push = (e: DomainEvent) => {
    if (e.seq <= lastSent) return
    lastSent = e.seq
    void stream.push({ id: String(e.seq), data: JSON.stringify(project(e)) })
  }
  const unsubscribe = subscribe({ tenantId, channels, send: (e) => (replaying ? buffer.push(e) : push(e)) })
  const heartbeat = setInterval(() => {
    void stream.push({ event: 'ping', data: JSON.stringify({ at: new Date().toISOString() }) })
  }, HEARTBEAT_MS)
  stream.onClosed(async () => {
    clearInterval(heartbeat)
    unsubscribe()
    release()
    await stream.close()
  })

  void (async () => {
    try {
      const current = await withTenant(tenantId, async ({ tx }) => {
        const rows = await tx.execute<{ value: string }>(sql`select value from counters where name = 'events'`)
        return Number(rows[0]?.value ?? 0)
      })
      // El QR es público: un Last-Event-ID viejo no puede obligar a leer toda la tabla
      if (opts.audience === 'public' && after !== undefined && current - after > PUBLIC_REPLAY_MAX) after = undefined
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
      logger.error('error en replay', { scope: 'sse', tenantId, err })
      release()
      await stream.close()
    }
  })()

  return stream.send()
}

/** Canales que puede escuchar cada rol */
export function allowedChannel(role: string, channel: string) {
  if (channel === 'cashier' || channel === 'dashboard') return role === 'admin' || role === 'cajero'
  // El canal waiter lleva ids de orden y mesa: la cocina (TV) usa solo kitchen:* y menu
  if (channel === 'waiter') return role !== 'cocina'
  return channel === 'menu' || channel === 'kitchen' || /^kitchen:[0-9a-f-]{36}$/.test(channel)
}

/** El canal `cashier` solo existe con el módulo de caja encendido */
export function moduleDeniedChannels(channels: string[], modules: { cashier: boolean }) {
  return modules.cashier ? [] : channels.filter((c) => c === 'cashier')
}
