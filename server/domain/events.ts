import { and, asc, gt } from 'drizzle-orm'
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

/** Replay para reconexión: eventos con seq > after que interesan a los canales pedidos */
export async function eventsAfter(ctx: TenantCtx, after: number, channels: string[], limit = 500) {
  const rows = await ctx.tx
    .select()
    .from(orderEvents)
    .where(and(gt(orderEvents.seq, after)))
    .orderBy(asc(orderEvents.seq))
    .limit(limit + 1)
  const hasMore = rows.length > limit
  const slice = rows.slice(0, limit)
  const events = slice.map(toDomainEvent).filter((e) => matchesChannels(e.channels, channels))
  return { events, lastSeq: slice.at(-1)?.seq ?? after, hasMore }
}
