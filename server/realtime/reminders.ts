import { sql } from 'drizzle-orm'
import { useDb } from '../db/client'
import { withTenant } from '../db/tenant'
import { remindOverduePickups } from '../domain/kitchen'

const INTERVAL_MS = 60_000
const g = globalThis as unknown as { __rdReminders?: ReturnType<typeof setInterval> }

/** Revisa cada minuto los ítems sin recoger y avisa a la mesera (evento pickup.overdue, una vez por ítem) */
export async function runReminders() {
  const tenants = (await useDb().execute(sql`select app_list_tenants() as id`)) as unknown as { id: string }[]
  for (const t of tenants) {
    await withTenant(t.id, (ctx) => remindOverduePickups(ctx)).catch((err) => console.error('[reminders]', t.id, err))
  }
}

export function startReminders() {
  if (g.__rdReminders) return
  g.__rdReminders = setInterval(() => void runReminders().catch((err) => console.error('[reminders]', err)), INTERVAL_MS)
}
