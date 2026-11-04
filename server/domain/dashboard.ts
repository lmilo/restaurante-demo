import { sql } from 'drizzle-orm'
import { PAYMENT_METHODS } from '../../shared/types'
import type { TenantCtx } from '../db/tenant'
import { loadSettings } from './menu'
import { localDateKey, startOfLocalDay } from './time'

const BILLABLE_SQL = sql`('sent','picked_up')`
/** postgres-js no serializa Date dentro de sql`` crudo: va como ISO con cast explícito */
const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`

type Row = Record<string, unknown>
const num = (v: unknown) => Number(v ?? 0)

async function rows<T = Row>(ctx: TenantCtx, query: ReturnType<typeof sql>): Promise<T[]> {
  return (await ctx.tx.execute(query)) as unknown as T[]
}

/**
 * Ventas = suma de líneas cobrables de las órdenes cerradas (pagadas) en el
 * rango. Los medios de pago y las propinas salen de los pagos del rango.
 * Las propinas se reportan en total, sin desglose por mesera (decisión §1 de la propuesta).
 */
async function salesBetween(ctx: TenantCtx, from: Date, to: Date) {
  const [r] = await rows(ctx, sql`
    select coalesce(sum(i.line_total), 0) as sales, count(distinct o.id) as orders
    from orders o join order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
    where o.status = 'closed' and o.closed_at >= ${ts(from)} and o.closed_at < ${ts(to)} and i.status in ${BILLABLE_SQL}`)
  const sales = num(r!.sales)
  const orders = num(r!.orders)
  return { sales, orders, avgTicket: orders ? Math.round(sales / orders) : 0 }
}

export async function dashboardToday(ctx: TenantCtx, now = new Date()) {
  const settings = await loadSettings(ctx)
  const tz = settings.timezone
  const from = startOfLocalDay(now, tz)
  const to = startOfLocalDay(now, tz, 1)
  const lateSec = settings.kitchenThresholds.lateMin * 60

  const summary = await salesBetween(ctx, from, to)

  const byHour = await rows(ctx, sql`
    select extract(hour from o.closed_at at time zone ${tz})::int as hour, coalesce(sum(i.line_total), 0) as sales, count(distinct o.id) as orders
    from orders o join order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
    where o.status = 'closed' and o.closed_at >= ${ts(from)} and o.closed_at < ${ts(to)} and i.status in ${BILLABLE_SQL}
    group by 1 order by 1`)

  const byChannel = await rows(ctx, sql`
    select o.channel, coalesce(sum(i.line_total), 0) as sales, count(distinct o.id) as orders
    from orders o join order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
    where o.status = 'closed' and o.closed_at >= ${ts(from)} and o.closed_at < ${ts(to)} and i.status in ${BILLABLE_SQL}
    group by 1`)

  const byMethod = await rows(ctx, sql`
    select method, coalesce(sum(amount), 0) as amount, coalesce(sum(tip_amount), 0) as tips, count(*) as count
    from payments where voided_at is null and created_at >= ${ts(from)} and created_at < ${ts(to)}
    group by 1`)

  const topProducts = await rows(ctx, sql`
    select i.product_id, i.name_snapshot as name, sum(i.qty) as qty, sum(i.line_total) as sales
    from orders o join order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
    where o.status = 'closed' and o.closed_at >= ${ts(from)} and o.closed_at < ${ts(to)} and i.status in ${BILLABLE_SQL}
    group by 1, 2 order by qty desc, sales desc limit 10`)

  // Tiempo de cocina = enviado (o disparado, si era curso retenido) → recogido por la mesera
  const START = sql`greatest(i.sent_at, coalesce(i.fired_at, i.sent_at))`
  const kitchenTimes = await rows(ctx, sql`
    select i.product_id, i.name_snapshot as name, count(*) as items,
      round(avg(extract(epoch from i.picked_up_at - ${START})) / 60.0, 1) as avg_minutes
    from order_items i
    where i.picked_up_at >= ${ts(from)} and i.picked_up_at < ${ts(to)} and i.sent_at is not null
    group by 1, 2 order by avg_minutes desc`)
  const [overall] = await rows(ctx, sql`
    select round(avg(extract(epoch from i.picked_up_at - ${START})) / 60.0, 1) as avg_minutes, count(*) as items
    from order_items i
    where i.picked_up_at >= ${ts(from)} and i.picked_up_at < ${ts(to)} and i.sent_at is not null`)

  // Ticket tarde: del envío al último recogido pasa lateMin; o sigue sin recoger y ya lo pasó
  const late = await rows(ctx, sql`
    select o.id as order_id, o.number, i.send_batch_id as batch_id, i.station_id,
      round(extract(epoch from coalesce(max(i.picked_up_at), now()) - min(${START})) / 60.0, 1) as minutes,
      bool_and(i.picked_up_at is not null) as picked_up
    from order_items i join orders o on o.id = i.order_id and o.tenant_id = i.tenant_id
    where i.sent_at >= ${ts(from)} and i.sent_at < ${ts(to)} and i.status in ${BILLABLE_SQL} and not i.held
    group by 1, 2, 3, 4
    having extract(epoch from coalesce(max(i.picked_up_at), now()) - min(${START})) > ${lateSec}
    order by minutes desc`)

  // Cortesías del día a precio de carta: de órdenes cerradas hoy y de las que siguen abiertas
  // (en un partido la cuenta vive horas; el dueño quiere ver lo regalado mientras pasa)
  const [comps] = await rows(ctx, sql`
    select coalesce(sum(i.qty), 0) as count, coalesce(sum(i.comp_value), 0) as value, count(distinct i.order_id) as orders
    from orders o join order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
    where i.comp_reason is not null and i.status in ${BILLABLE_SQL}
      and ((o.status = 'closed' and o.closed_at >= ${ts(from)} and o.closed_at < ${ts(to)}) or o.status = 'open')`)
  const compsByReason = await rows(ctx, sql`
    select i.comp_reason as reason, coalesce(sum(i.qty), 0) as count, coalesce(sum(i.comp_value), 0) as value
    from orders o join order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
    where i.comp_reason is not null and i.status in ${BILLABLE_SQL}
      and ((o.status = 'closed' and o.closed_at >= ${ts(from)} and o.closed_at < ${ts(to)}) or o.status = 'open')
    group by 1 order by value desc`)

  const [live] = await rows(ctx, sql`
    select count(distinct o.id) as open_orders, coalesce(sum(i.line_total) filter (where i.status in ${BILLABLE_SQL}), 0) as open_amount,
      count(distinct o.table_id) as occupied_tables
    from orders o left join order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
    where o.status = 'open'`)

  const methodMap = new Map(byMethod.map((m) => [m.method as string, m]))
  // Sin caja no hay ventas que reportar: las claves monetarias se omiten (no van en 0)
  const money = settings.modules.cashier
  return {
    date: localDateKey(now, tz),
    timezone: tz,
    generatedAt: now.toISOString(),
    orders: summary.orders,
    live: {
      openOrders: num(live?.open_orders),
      occupiedTables: num(live?.occupied_tables),
      ...(money ? { openAmount: num(live?.open_amount) } : {})
    },
    comps: {
      count: num(comps?.count),
      orders: num(comps?.orders),
      byReason: compsByReason.map((r) => ({ reason: r.reason as string, count: num(r.count), ...(money ? { value: num(r.value) } : {}) })),
      ...(money ? { value: num(comps?.value) } : {})
    },
    topProducts: topProducts.map((p) => ({
      productId: p.product_id as string,
      name: p.name as string,
      qty: num(p.qty),
      ...(money ? { sales: num(p.sales) } : {})
    })),
    ...(money
      ? {
          sales: summary.sales,
          avgTicket: summary.avgTicket,
          tipsTotal: byMethod.reduce((a, m) => a + num(m.tips), 0),
          byHour: Array.from({ length: 24 }, (_, h) => {
            const r = byHour.find((x) => num(x.hour) === h)
            return { hour: h, sales: num(r?.sales), orders: num(r?.orders) }
          }),
          byChannel: ['mesa', 'barra', 'llevar', 'qr'].map((c) => {
            const r = byChannel.find((x) => x.channel === c)
            return { channel: c, sales: num(r?.sales), orders: num(r?.orders) }
          }),
          byMethod: PAYMENT_METHODS.map((m) => ({
            method: m,
            amount: num(methodMap.get(m)?.amount),
            tips: num(methodMap.get(m)?.tips),
            count: num(methodMap.get(m)?.count)
          }))
        }
      : {}),
    kitchen: {
      thresholds: settings.kitchenThresholds,
      sentToPickupMinutes: {
        average: overall?.avg_minutes == null ? null : num(overall.avg_minutes),
        items: num(overall?.items),
        byProduct: kitchenTimes.map((k) => ({ productId: k.product_id as string, name: k.name as string, items: num(k.items), averageMinutes: num(k.avg_minutes) }))
      },
      lateTickets: late.map((l) => ({
        orderId: l.order_id as string,
        orderNumber: num(l.number),
        batchId: l.batch_id as string,
        stationId: l.station_id as string,
        sentToPickupMinutes: num(l.minutes),
        pickedUp: Boolean(l.picked_up)
      })),
      lateCount: late.length
    }
  }
}

/** Comparativo: hoy contra el promedio diario de los N días anteriores (sin hoy) */
export async function dashboardCompare(ctx: TenantCtx, days: 7 | 30, now = new Date()) {
  const settings = await loadSettings(ctx)
  const tz = settings.timezone
  const todayStart = startOfLocalDay(now, tz)
  const from = startOfLocalDay(now, tz, -days)
  const nowTime = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now)

  const daily = await rows(ctx, sql`
    select to_char((o.closed_at at time zone ${tz})::date, 'YYYY-MM-DD') as day,
      coalesce(sum(i.line_total), 0) as sales, count(distinct o.id) as orders,
      coalesce(sum(i.line_total) filter (where (o.closed_at at time zone ${tz})::time <= ${nowTime}::time), 0) as sales_until_now
    from orders o join order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
    where o.status = 'closed' and o.closed_at >= ${ts(from)} and o.closed_at < ${ts(todayStart)} and i.status in ${BILLABLE_SQL}
    group by 1 order by 1`)
  const tips = await rows(ctx, sql`
    select to_char((created_at at time zone ${tz})::date, 'YYYY-MM-DD') as day, coalesce(sum(tip_amount), 0) as tips
    from payments where voided_at is null and created_at >= ${ts(from)} and created_at < ${ts(todayStart)} group by 1`)

  const series = Array.from({ length: days }, (_, k) => {
    const key = localDateKey(startOfLocalDay(now, tz, k - days), tz)
    const d = daily.find((x) => x.day === key)
    const sales = num(d?.sales)
    const orders = num(d?.orders)
    return {
      date: key,
      sales,
      orders,
      avgTicket: orders ? Math.round(sales / orders) : 0,
      salesUntilNow: num(d?.sales_until_now),
      tips: num(tips.find((t) => t.day === key)?.tips)
    }
  })
  const avg = (f: (s: (typeof series)[number]) => number) => Math.round(series.reduce((a, s) => a + f(s), 0) / days)
  const totalOrders = series.reduce((a, s) => a + s.orders, 0)
  const totalSales = series.reduce((a, s) => a + s.sales, 0)
  const today = await salesBetween(ctx, todayStart, startOfLocalDay(now, tz, 1))
  const average = {
    sales: avg((s) => s.sales),
    orders: Math.round((totalOrders / days) * 10) / 10,
    avgTicket: totalOrders ? Math.round(totalSales / totalOrders) : 0,
    salesUntilNow: avg((s) => s.salesUntilNow),
    tips: avg((s) => s.tips)
  }
  const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 1000) / 10 : null)
  return {
    days,
    timezone: tz,
    today,
    average,
    // Hoy aún no termina: la comparación justa es contra lo vendido hasta esta misma hora
    deltaPct: {
      salesVsAvgUntilNow: pct(today.sales, average.salesUntilNow),
      avgTicket: pct(today.avgTicket, average.avgTicket)
    },
    series
  }
}

/**
 * Promedio de ventas por hora de los N días anteriores (sin hoy), para comparar con
 * `byHour` de hoy. Siempre trae las 24 horas locales; `sales` es el promedio diario de esa hora.
 */
export async function dashboardHourly(ctx: TenantCtx, days: 7 | 30, now = new Date()) {
  const tz = (await loadSettings(ctx)).timezone
  const from = startOfLocalDay(now, tz, -days)
  const to = startOfLocalDay(now, tz)
  const byHour = await rows(ctx, sql`
    select extract(hour from o.closed_at at time zone ${tz})::int as hour, coalesce(sum(i.line_total), 0) as sales, count(distinct o.id) as orders
    from orders o join order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
    where o.status = 'closed' and o.closed_at >= ${ts(from)} and o.closed_at < ${ts(to)} and i.status in ${BILLABLE_SQL}
    group by 1`)
  return {
    days,
    byHour: Array.from({ length: 24 }, (_, h) => {
      const r = byHour.find((x) => num(x.hour) === h)
      return { hour: h, sales: Math.round(num(r?.sales) / days), orders: Math.round((num(r?.orders) / days) * 10) / 10 }
    })
  }
}
