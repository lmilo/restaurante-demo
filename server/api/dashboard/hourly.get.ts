import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { loadSettings } from '../../domain/menu'
import { startOfLocalDay } from '../../domain/time'

/**
 * Promedio de ventas por hora de los N días anteriores (sin hoy), para comparar con `byHour` de
 * `/api/dashboard/today`. Siempre trae las 24 horas locales; `sales` es el promedio diario de esa hora.
 */
export default defineStaffHandler(['admin'], async (event, ctx) => {
  const q = query(event, z.object({ days: z.enum(['7', '30']).default('7') }))
  const days = Number(q.days)
  const now = new Date()
  const tz = (await loadSettings(ctx)).timezone
  const from = startOfLocalDay(now, tz, -days)
  const to = startOfLocalDay(now, tz)
  const rows = (await ctx.tx.execute(sql`
    select extract(hour from o.closed_at at time zone ${tz})::int as hour, coalesce(sum(i.line_total), 0) as sales, count(distinct o.id) as orders
    from orders o join order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
    where o.status = 'closed' and o.closed_at >= ${from.toISOString()}::timestamptz and o.closed_at < ${to.toISOString()}::timestamptz
      and i.status in ('sent','picked_up')
    group by 1`)) as unknown as Array<{ hour: number; sales: string; orders: string }>
  return {
    days,
    byHour: Array.from({ length: 24 }, (_, h) => {
      const r = rows.find((x) => Number(x.hour) === h)
      return { hour: h, sales: Math.round(Number(r?.sales ?? 0) / days), orders: Math.round((Number(r?.orders ?? 0) / days) * 10) / 10 }
    })
  }
})
