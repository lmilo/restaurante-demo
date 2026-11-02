import { lt, sql } from 'drizzle-orm'
import { useDb } from '../db/client'
import { idempotencyKeys } from '../db/schema'
import { withTenant, type TenantCtx } from '../db/tenant'
import { purgeLoginThrottle } from '../domain/auth'
import { remindOverduePickups } from '../domain/kitchen'

const INTERVAL_MS = 60_000
const PURGE_EVERY_MS = 60 * 60_000
const g = globalThis as unknown as { __rdReminders?: ReturnType<typeof setInterval>; __rdLastPurge?: number }

/** Mantenimiento: las llaves de idempotencia solo sirven para reintentos cercanos; el freno, para fallos recientes */
export async function purgeStale(ctx: TenantCtx) {
  await ctx.tx.delete(idempotencyKeys).where(lt(idempotencyKeys.createdAt, sql`now() - interval '48 hours'`))
  await purgeLoginThrottle(ctx.tx)
}

/** Revisa cada minuto los ítems sin recoger y avisa a la mesera (evento pickup.overdue, una vez por ítem) */
export async function runReminders() {
  const tenants = (await useDb().execute(sql`select app_list_tenants() as id`)) as unknown as { id: string }[]
  const purge = Date.now() - (g.__rdLastPurge ?? 0) > PURGE_EVERY_MS
  if (purge) g.__rdLastPurge = Date.now()
  for (const t of tenants) {
    await withTenant(t.id, (ctx) => remindOverduePickups(ctx)).catch((err) => console.error('[reminders]', t.id, err))
    if (purge) await withTenant(t.id, purgeStale).catch((err) => console.error('[purge]', t.id, err))
  }
}

export function startReminders() {
  if (g.__rdReminders) return
  g.__rdReminders = setInterval(() => void runReminders().catch((err) => console.error('[reminders]', err)), INTERVAL_MS)
}
