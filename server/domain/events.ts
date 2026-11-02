import { and, arrayOverlaps, asc, gt, lte, or, sql, type SQL } from 'drizzle-orm'
import type { DomainEvent } from '../../shared/types'
import { orderEvents } from '../db/schema'
import type { TenantCtx } from '../db/tenant'
import { matchesChannels } from './channels'

export function toDomainEvent(r: typeof orderEvents.$inferSelect): DomainEvent {
  return {
    seq: r.seq,
    type: r.type,
    orderId: r.orderId,
    channels: r.channels,
    payload: r.payload,
    actorId: r.actorId,
    at: r.at.toISOString()
  }
}

/** Mismas reglas que matchesChannels, pero en SQL: el replay no trae filas que luego se descartan */
function channelFilter(channels: string[]): SQL | undefined {
  const parts: SQL[] = []
  const exact = channels.filter(Boolean)
  if (exact.length) parts.push(arrayOverlaps(orderEvents.channels, exact))
  if (channels.includes('kitchen')) parts.push(sql`exists (select 1 from unnest(${orderEvents.channels}) as c where c like 'kitchen:%')`)
  if (channels.some((c) => c.startsWith('kitchen'))) parts.push(sql`'kitchen' = any(${orderEvents.channels})`)
  return parts.length ? or(...parts) : undefined
}

/**
 * Replay para reconexión: eventos con seq > after que interesan a los canales pedidos.
 *
 * `lastSeq` avanza hasta el último seq existente al consultar aunque ninguno sea
 * de estos canales: el cliente no vuelve a escanear lo mismo. El seq es
 * contiguo y en orden de commit (contador bloqueado, db/tenant.ts), así que todo
 * lo que está por debajo del máximo visible ya está confirmado.
 */
export async function eventsAfter(ctx: TenantCtx, after: number, channels: string[], limit = 500) {
  const [top] = await ctx.tx.select({ max: sql<string | null>`max(${orderEvents.seq})` }).from(orderEvents)
  const max = Math.max(after, Number(top?.max ?? 0))
  const filter = channelFilter(channels)
  if (!filter || max <= after) return { events: [] as DomainEvent[], lastSeq: max, hasMore: false }
  const rows = await ctx.tx
    .select()
    .from(orderEvents)
    .where(and(gt(orderEvents.seq, after), lte(orderEvents.seq, max), filter))
    .orderBy(asc(orderEvents.seq))
    .limit(limit + 1)
  const hasMore = rows.length > limit
  const slice = rows.slice(0, limit)
  const events = slice.map(toDomainEvent).filter((e) => matchesChannels(e.channels, channels))
  return { events, lastSeq: hasMore ? slice.at(-1)!.seq : max, hasMore }
}

/** Lo único que necesita la carta pública: nada de actor, orden ni datos internos */
const PUBLIC_PAYLOAD_KEYS = ['products', 'entity', 'id'] as const

export function toPublicEvent(e: DomainEvent): DomainEvent {
  const payload: Record<string, unknown> = {}
  for (const k of PUBLIC_PAYLOAD_KEYS) if (k in e.payload) payload[k] = e.payload[k]
  return { seq: e.seq, type: e.type, orderId: null, channels: ['menu'], payload, actorId: null, at: e.at }
}
