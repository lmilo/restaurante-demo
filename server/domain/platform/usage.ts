import { sql } from 'drizzle-orm'
import type { TenantCtx } from '../../db/tenant'
import { loadSettings } from '../menu'
import { localDateKey, startOfLocalDay } from '../time'

export interface WeekUsage {
  /** Lunes de la semana en la zona del bar ('YYYY-MM-DD') */
  weekStart: string
  orders: number
  items: number
  sales: number
  activeStaff: number
  devicesSeen: number
}

const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`
type Row = Record<string, unknown>
const rows = async (ctx: TenantCtx, q: ReturnType<typeof sql>) => (await ctx.tx.execute(q)) as unknown as Row[]

const COLS = {
  'o.opened_at': sql`o.opened_at`,
  'o.closed_at': sql`o.closed_at`,
  'i.created_at': sql`i.created_at`,
  'd.last_seen_at': sql`d.last_seen_at`
} as const
type UsageCol = keyof typeof COLS

/**
 * Uso por semana (lunes a domingo, zona del bar) de las últimas `weeks` semanas, la actual incluida.
 * Solo agregados: nunca filas de negocio.
 *
 * - orders: órdenes abiertas (opened_at) en la semana.
 * - items: ítems enviados o recogidos (se excluyen borradores, anulados y rechazados por agotado).
 * - sales: misma definición que dashboard.ts: líneas cobrables (sent/picked_up) de órdenes CERRADAS, por closed_at.
 *   Un bar sin caja también cierra sus órdenes (cuenta de barra), así que no hay otra fuente de ventas: la
 *   definición es la misma con o sin módulo de caja y no se leen pagos.
 * - activeStaff: usuarios distintos que abrieron órdenes o crearon ítems en la semana.
 * - devicesSeen: equipos cuyo ÚNICO last_seen_at cae en la semana. Aproximado: solo guardamos la última vez que
 *   se vio cada equipo, no un historial; un equipo activo toda la semana pero visto la semana siguiente no cuenta
 *   en la anterior. Las semanas recientes son confiables, las viejas subestiman.
 */
export async function weeklyUsage(ctx: TenantCtx, weeks = 8, now = new Date()): Promise<WeekUsage[]> {
  const tz = (await loadSettings(ctx)).timezone
  const today = localDateKey(now, tz)
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay() // 0 = domingo
  const sinceMonday = (dow + 6) % 7
  const starts = Array.from({ length: weeks }, (_, k) => startOfLocalDay(now, tz, -sinceMonday - 7 * (weeks - 1 - k)))
  const from = starts[0]!
  const to = startOfLocalDay(now, tz, -sinceMonday + 7)
  // Las columnas salen de una lista cerrada y la zona va como parámetro: ningún texto dinámico entra al SQL.
  // Los GROUP BY son posicionales (`group by 1`), así que el parámetro repetido no rompe el agrupado.
  const wk = (col: UsageCol) => sql`to_char(date_trunc('week', ${COLS[col]} at time zone ${tz}), 'YYYY-MM-DD')`
  const range = (col: UsageCol) => sql`${COLS[col]} >= ${ts(from)} and ${COLS[col]} < ${ts(to)}`

  const [ordersR, itemsR, salesR, staffR, devicesR] = [
    await rows(ctx, sql`select ${wk('o.opened_at')} as w, count(*) as n from orders o where ${range('o.opened_at')} group by 1`),
    await rows(ctx, sql`select ${wk('i.created_at')} as w, count(*) as n from order_items i where i.status in ('sent','picked_up') and ${range('i.created_at')} group by 1`),
    await rows(ctx, sql`
      select ${wk('o.closed_at')} as w, coalesce(sum(i.line_total), 0) as n
      from orders o join order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
      where o.status = 'closed' and i.status in ('sent','picked_up') and ${range('o.closed_at')} group by 1`),
    await rows(ctx, sql`
      select w, count(distinct u) as n from (
        select ${wk('o.opened_at')} as w, o.opened_by as u from orders o where ${range('o.opened_at')}
        union all
        select ${wk('i.created_at')}, i.created_by from order_items i where ${range('i.created_at')}
      ) s group by 1`),
    await rows(ctx, sql`select ${wk('d.last_seen_at')} as w, count(*) as n from devices d where ${range('d.last_seen_at')} group by 1`)
  ]
  const by = (r: Row[]) => new Map(r.map((x) => [String(x.w), Number(x.n)]))
  const [o, i, s, st, d] = [by(ordersR), by(itemsR), by(salesR), by(staffR), by(devicesR)]
  return starts.map((start) => {
    const weekStart = localDateKey(start, tz)
    return {
      weekStart,
      orders: o.get(weekStart) ?? 0,
      items: i.get(weekStart) ?? 0,
      sales: s.get(weekStart) ?? 0,
      activeStaff: st.get(weekStart) ?? 0,
      devicesSeen: d.get(weekStart) ?? 0
    }
  })
}
