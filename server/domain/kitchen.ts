import { and, asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { diningTables, orderItemModifiers, orderItems, orders, stations, users } from '../db/schema'
import type { TenantCtx } from '../db/tenant'
import { CH } from './channels'
import { conflict } from './errors'
import { loadSettings } from './menu'
import { assertOpen, emitPickedUp, lockOrder } from './orders'

/**
 * Cocina cero clics: la pantalla de cocina es solo lectura. Lo enviado aparece
 * como ticket y sale cuando la mesera lo recoge en el pase (picked_up).
 */

async function modifiersFor(ctx: TenantCtx, itemIds: string[]) {
  const mods = itemIds.length
    ? await ctx.tx.select().from(orderItemModifiers).where(inArray(orderItemModifiers.orderItemId, itemIds))
    : []
  const map = new Map<string, { group: string; name: string }[]>()
  for (const m of mods) map.set(m.orderItemId, [...(map.get(m.orderItemId) ?? []), { group: m.groupNameSnapshot, name: m.nameSnapshot }])
  return map
}

/** Desde cuándo corre el reloj de un ítem: envío, o disparo si era un curso retenido */
const startedAt = (i: { sentAt: Date | null; firedAt: Date | null }) =>
  i.firedAt && i.sentAt && i.firedAt > i.sentAt ? i.firedAt : i.sentAt!

/**
 * Tickets vivos: ítems `sent` de órdenes abiertas, agrupados por envío
 * (send_batch_id) y estación. Las alergias van en un campo aparte para
 * pintarlas destacadas.
 */
export async function getTickets(ctx: TenantCtx, stationId?: string) {
  const settings = await loadSettings(ctx)
  const conds = [eq(orderItems.status, 'sent'), isNotNull(orderItems.sendBatchId), eq(orders.status, 'open')]
  if (stationId) conds.push(eq(orderItems.stationId, stationId))
  const rows = await ctx.tx
    .select({ item: orderItems, order: orders, tableLabel: diningTables.label, waiterName: users.name })
    .from(orderItems)
    .innerJoin(orders, and(eq(orders.id, orderItems.orderId), eq(orders.tenantId, orderItems.tenantId)))
    .leftJoin(diningTables, and(eq(diningTables.id, orders.tableId), eq(diningTables.tenantId, orders.tenantId)))
    .leftJoin(users, and(eq(users.id, orders.openedBy), eq(users.tenantId, orders.tenantId)))
    .where(and(...conds))
    .orderBy(asc(orderItems.sentAt), asc(orderItems.createdAt))
  const mods = await modifiersFor(ctx, rows.map((r) => r.item.id))

  // Lo ya recogido de esos mismos envíos: el ticket parcial muestra "2 de 5" sin que la UI pida cada orden
  const batchIds = [...new Set(rows.map((r) => r.item.sendBatchId!))]
  const pickedRows = batchIds.length
    ? await ctx.tx
        .select({ batchId: orderItems.sendBatchId, stationId: orderItems.stationId, name: orderItems.nameSnapshot, qty: orderItems.qty })
        .from(orderItems)
        .where(and(inArray(orderItems.sendBatchId, batchIds), eq(orderItems.status, 'picked_up')))
        .orderBy(asc(orderItems.pickedUpAt))
    : []
  const pickedByTicket = new Map<string, { name: string; qty: number }[]>()
  for (const p of pickedRows) {
    const key = `${p.batchId}:${p.stationId}`
    pickedByTicket.set(key, [...(pickedByTicket.get(key) ?? []), { name: p.name, qty: p.qty }])
  }

  const groups = new Map<string, typeof rows>()
  for (const r of rows) {
    const key = `${r.item.sendBatchId}:${r.item.stationId}`
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  const now = Date.now()
  const { warnMin, lateMin } = settings.kitchenThresholds
  return {
    thresholds: settings.kitchenThresholds,
    serverTime: new Date(now).toISOString(),
    tickets: [...groups.values()].map((group) => {
      const first = group[0]!
      const active = group.filter((r) => !r.item.held)
      // El ticket envejece desde el ítem activo más antiguo; si todo está retenido, desde el envío
      const start = new Date(Math.min(...(active.length ? active : group).map((r) => startedAt(r.item).getTime())))
      const ageMin = (now - start.getTime()) / 60000
      return {
        batchId: first.item.sendBatchId!,
        stationId: first.item.stationId,
        orderId: first.order.id,
        orderNumber: first.order.number,
        channel: first.order.channel,
        tableLabel: first.tableLabel,
        tabName: first.order.tabName,
        waiterName: first.waiterName,
        orderNote: first.order.note,
        sentAt: first.item.sentAt!.toISOString(),
        startedAt: start.toISOString(),
        ageSeconds: Math.floor(ageMin * 60),
        urgency: active.length === 0 ? 'ok' : ageMin >= lateMin ? 'late' : ageMin >= warnMin ? 'warn' : 'ok',
        allHeld: active.length === 0,
        hasAllergy: group.some((r) => r.item.hasAllergy),
        items: group.map((r) => ({
          id: r.item.id,
          name: r.item.nameSnapshot,
          qty: r.item.qty,
          modifiers: mods.get(r.item.id) ?? [],
          quickNotes: r.item.quickNotes,
          notes: r.item.notes,
          allergy: r.item.hasAllergy ? { note: r.item.allergyNote } : null,
          seat: r.item.seat,
          course: r.item.course,
          held: r.item.held
        })),
        pickedItems: pickedByTicket.get(`${first.item.sendBatchId}:${first.item.stationId}`) ?? []
      }
    })
  }
}

/** La mesera recoge el ticket completo de un toque (lo retenido se queda en cocina) */
export async function pickupTicket(ctx: TenantCtx, batchId: string, stationId?: string) {
  // Bloquea la orden y exige que siga abierta: cerrar deja lo no recogido en `sent` a propósito
  const [first] = await ctx.tx.select({ orderId: orderItems.orderId }).from(orderItems).where(eq(orderItems.sendBatchId, batchId)).limit(1)
  if (!first) throw conflict('nothing_to_pickup', 'El ticket no tiene ítems por recoger')
  assertOpen(await lockOrder(ctx, first.orderId))
  const conds = [eq(orderItems.sendBatchId, batchId), eq(orderItems.status, 'sent'), eq(orderItems.held, false)]
  if (stationId) conds.push(eq(orderItems.stationId, stationId))
  const picked = await ctx.tx.update(orderItems).set({ status: 'picked_up', pickedUpAt: new Date() }).where(and(...conds)).returning()
  if (!picked.length) throw conflict('nothing_to_pickup', 'El ticket no tiene ítems por recoger')
  await ctx.tx
    .update(orders)
    .set({ version: sql`${orders.version} + 1` })
    .where(eq(orders.id, picked[0]!.orderId))
  emitPickedUp(ctx, picked[0]!.orderId, picked, batchId)
  return { batchId, orderId: picked[0]!.orderId, itemIds: picked.map((i) => i.id) }
}

/** All-day: total vivo por plato y combinación de modificadores ("6 Budweiser, 2 en michelada") */
export async function allDay(ctx: TenantCtx, stationId?: string) {
  const conds = [eq(orderItems.status, 'sent')]
  if (stationId) conds.push(eq(orderItems.stationId, stationId))
  const rows = await ctx.tx
    .select({ item: orderItems })
    .from(orderItems)
    .innerJoin(orders, and(eq(orders.id, orderItems.orderId), eq(orders.tenantId, orderItems.tenantId), eq(orders.status, 'open')))
    .where(and(...conds))
  const mods = await modifiersFor(ctx, rows.map((r) => r.item.id))
  const byProduct = new Map<
    string,
    { productId: string; name: string; stationId: string; qty: number; heldQty: number; variants: Map<string, { modifiers: string[]; qty: number }> }
  >()
  for (const { item: r } of rows) {
    const p = byProduct.get(r.productId) ?? { productId: r.productId, name: r.nameSnapshot, stationId: r.stationId, qty: 0, heldQty: 0, variants: new Map() }
    p.qty += r.qty
    if (r.held) p.heldQty += r.qty
    const names = (mods.get(r.id) ?? []).map((m) => m.name).sort()
    const key = names.join('|')
    const v = p.variants.get(key) ?? { modifiers: names, qty: 0 }
    v.qty += r.qty
    p.variants.set(key, v)
    byProduct.set(r.productId, p)
  }
  return {
    items: [...byProduct.values()]
      .sort((a, b) => b.qty - a.qty)
      .map((p) => ({ ...p, variants: [...p.variants.values()].sort((a, b) => b.qty - a.qty) }))
  }
}

/**
 * Estaciones para operar (cocina, selectores, conteo de «una sola estación»): solo las activas.
 * `includeInactive` es para quien debe resolver nombres de historia (tableros) o administrar.
 */
export async function listStations(ctx: TenantCtx, opts: { includeInactive?: boolean } = {}) {
  const rows = await ctx.tx.select().from(stations).where(opts.includeInactive ? undefined : eq(stations.active, true)).orderBy(asc(stations.sort))
  return rows.map((s) => ({ id: s.id, name: s.name, sort: s.sort, active: s.active }))
}

async function overdueRows(ctx: TenantCtx, lateMin: number, onlyUnreminded: boolean) {
  const conds = [
    eq(orderItems.status, 'sent'),
    eq(orderItems.held, false),
    eq(orders.status, 'open'),
    sql`greatest(${orderItems.sentAt}, coalesce(${orderItems.firedAt}, ${orderItems.sentAt})) < now() - make_interval(mins => ${lateMin})`
  ]
  const q = ctx.tx
    .select({ item: orderItems, order: orders, tableLabel: diningTables.label })
    .from(orderItems)
    .innerJoin(orders, and(eq(orders.id, orderItems.orderId), eq(orders.tenantId, orderItems.tenantId)))
    .leftJoin(diningTables, and(eq(diningTables.id, orders.tableId), eq(diningTables.tenantId, orders.tenantId)))
  if (!onlyUnreminded) return q.where(and(...conds)).orderBy(asc(orderItems.sentAt))
  // Con varias instancias cada una corre el recordatorio: SKIP LOCKED evita avisar dos veces
  conds.push(isNull(orderItems.pickupRemindedAt))
  return q.where(and(...conds)).orderBy(asc(orderItems.sentAt)).for('update', { of: orderItems, skipLocked: true })
}

function groupByOrder(rows: Awaited<ReturnType<typeof overdueRows>>) {
  const now = Date.now()
  const byOrder = new Map<string, typeof rows>()
  for (const r of rows) byOrder.set(r.order.id, [...(byOrder.get(r.order.id) ?? []), r])
  return [...byOrder.values()].map((group) => {
    const oldest = Math.min(...group.map((r) => startedAt(r.item).getTime()))
    return {
      orderId: group[0]!.order.id,
      orderNumber: group[0]!.order.number,
      tableId: group[0]!.order.tableId,
      tableLabel: group[0]!.tableLabel,
      tabName: group[0]!.order.tabName,
      channel: group[0]!.order.channel,
      minutesWaiting: Math.floor((now - oldest) / 60000),
      items: group.map((r) => ({
        id: r.item.id,
        name: r.item.nameSnapshot,
        qty: r.item.qty,
        stationId: r.item.stationId,
        batchId: r.item.sendBatchId,
        sentAt: r.item.sentAt!.toISOString()
      }))
    }
  })
}

/** Recordatorio para la mesera: lo enviado que lleva más de lateMin sin recoger ("mesa 4 lleva 25 min") */
export async function pendingPickups(ctx: TenantCtx) {
  const settings = await loadSettings(ctx)
  const lateMin = settings.kitchenThresholds.lateMin
  return { lateMin, orders: groupByOrder(await overdueRows(ctx, lateMin, false)) }
}

/**
 * Emite `pickup.overdue` una sola vez por ítem cuando pasa el umbral. Lo llama
 * un intervalo del servidor (plugin realtime); la consulta pendingPickups da la
 * lista completa en cualquier momento.
 */
export async function remindOverduePickups(ctx: TenantCtx) {
  const settings = await loadSettings(ctx)
  const lateMin = settings.kitchenThresholds.lateMin
  const rows = await overdueRows(ctx, lateMin, true)
  if (!rows.length) return []
  await ctx.tx
    .update(orderItems)
    .set({ pickupRemindedAt: new Date() })
    .where(inArray(orderItems.id, rows.map((r) => r.item.id)))
  const groups = groupByOrder(rows)
  for (const g of groups) {
    ctx.emit({
      type: 'pickup.overdue',
      orderId: g.orderId,
      channels: [CH.waiter],
      payload: { orderId: g.orderId, tableId: g.tableId, itemIds: g.items.map((i) => i.id), minutesWaiting: g.minutesWaiting, lateMin }
    })
  }
  return groups
}
