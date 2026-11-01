import { randomBytes } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type { DomainEvent } from '../../shared/types'
import { useDb, type Db, type Tx } from './client'
import { orderEvents } from './schema'

export const NOTIFY_CHANNEL = 'app_events'
/** NOTIFY admite < 8000 bytes; por encima se manda solo (tenant, seq) y el listener consulta */
const MAX_NOTIFY_BYTES = 7500

export interface EmitInput {
  type: string
  orderId?: string | null
  channels: string[]
  payload?: Record<string, unknown>
}

export interface TenantCtx {
  tx: Tx
  tenantId: string
  actorId: string | null
  /** Encola un evento de dominio; se escribe y notifica al final de la transacción */
  emit: (event: EmitInput) => void
  /** Eventos ya escritos (disponibles después de withTenant) */
  readonly events: DomainEvent[]
}

/**
 * Abre una transacción con el tenant fijado para RLS.
 *
 * set_config(..., true) deja el valor local a la transacción: no sobrevive en
 * conexiones reutilizadas por el pool. Los eventos se escriben al final, con un
 * único bloqueo del contador por tenant: así el orden de seq coincide con el de
 * commit y un cliente que pide `after=seq` nunca se salta un evento.
 */
export async function withTenant<T>(
  tenantId: string,
  fn: (ctx: TenantCtx) => Promise<T>,
  opts: { actorId?: string | null; db?: Db } = {}
): Promise<T> {
  const db = opts.db ?? useDb()
  const written: DomainEvent[] = []
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`)
    const queue: EmitInput[] = []
    const ctx: TenantCtx = {
      tx,
      tenantId,
      actorId: opts.actorId ?? null,
      emit: (e) => queue.push(e),
      events: written
    }
    const result = await fn(ctx)
    if (queue.length) written.push(...(await flushEvents(tx, tenantId, ctx.actorId, queue)))
    return result
  })
}

async function flushEvents(tx: Tx, tenantId: string, actorId: string | null, queue: EmitInput[]) {
  const last = await nextCounter(tx, tenantId, 'events', queue.length)
  const first = last - queue.length + 1
  const rows = queue.map((e, i) => ({
    tenantId,
    seq: first + i,
    orderId: e.orderId ?? null,
    type: e.type,
    channels: [...new Set(e.channels)],
    payload: e.payload ?? {},
    actorId
  }))
  const inserted = await tx.insert(orderEvents).values(rows).returning()
  const events: DomainEvent[] = inserted.map((r) => ({
    seq: r.seq,
    type: r.type,
    orderId: r.orderId,
    channels: r.channels,
    payload: r.payload,
    actorId: r.actorId,
    at: r.at.toISOString()
  }))
  for (const ev of events) {
    let message = JSON.stringify({ t: tenantId, e: ev })
    if (Buffer.byteLength(message) > MAX_NOTIFY_BYTES) message = JSON.stringify({ t: tenantId, s: ev.seq })
    await tx.execute(sql`select pg_notify(${NOTIFY_CHANNEL}, ${message})`)
  }
  return events
}

/** Incrementa un contador del tenant y devuelve el nuevo valor (bloquea la fila hasta el commit). */
export async function nextCounter(tx: Tx, tenantId: string, name: string, by = 1): Promise<number> {
  const rows = await tx.execute<{ value: string }>(sql`
    insert into counters (tenant_id, name, value) values (${tenantId}, ${name}, ${by})
    on conflict (tenant_id, name) do update set value = counters.value + ${by}
    returning value`)
  return Number(rows[0]!.value)
}

/** UUIDv7: ordenable por tiempo, sirve para IDs generados en el cliente (offline). */
export function uuidv7(): string {
  const bytes = randomBytes(16)
  const ts = BigInt(Date.now())
  for (let i = 0; i < 6; i++) bytes[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn)
  bytes[6] = (bytes[6]! & 0x0f) | 0x70
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
