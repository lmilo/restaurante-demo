import { createHash } from 'node:crypto'
import { and, eq, sql } from 'drizzle-orm'
import { idempotencyKeys } from '../db/schema'
import type { TenantCtx } from '../db/tenant'
import { DomainError } from './errors'

/**
 * Ejecuta `fn` una sola vez por (tenant, key). La fila se inserta al inicio de
 * la transacción: una segunda petición concurrente con la misma clave queda
 * bloqueada en el índice único hasta el commit de la primera y luego recibe la
 * respuesta guardada. Si `fn` falla, la transacción se revierte y la clave
 * queda libre para reintentar.
 */
export async function withIdempotency<T>(
  ctx: TenantCtx,
  key: string | undefined | null,
  scope: string,
  request: unknown,
  fn: () => Promise<T>
): Promise<{ result: T; replayed: boolean }> {
  if (!key) return { result: await fn(), replayed: false }
  if (key.length > 200) throw new DomainError(400, 'idempotency_key_invalid', 'Idempotency-Key demasiado larga')

  const requestHash = createHash('sha256').update(JSON.stringify(request ?? null)).digest('hex')
  const inserted = await ctx.tx
    .insert(idempotencyKeys)
    .values({ tenantId: ctx.tenantId, key, scope, requestHash })
    .onConflictDoNothing()
    .returning({ key: idempotencyKeys.key })

  if (inserted.length === 0) {
    const [row] = await ctx.tx
      .select()
      .from(idempotencyKeys)
      .where(and(eq(idempotencyKeys.tenantId, ctx.tenantId), eq(idempotencyKeys.key, key)))
    if (!row || row.scope !== scope || row.requestHash !== requestHash) {
      throw new DomainError(422, 'idempotency_key_reused', 'La Idempotency-Key ya se usó con otra petición')
    }
    return { result: row.response as T, replayed: true }
  }

  // Ida y vuelta por JSON: la primera respuesta y la repetida tienen la misma forma
  const result = JSON.parse(JSON.stringify(await fn())) as T
  await ctx.tx
    .update(idempotencyKeys)
    .set({ response: sql`${JSON.stringify(result)}::jsonb`, statusCode: 200 })
    .where(and(eq(idempotencyKeys.tenantId, ctx.tenantId), eq(idempotencyKeys.key, key)))
  return { result, replayed: false }
}
