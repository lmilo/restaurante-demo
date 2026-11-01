import { and, asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import { diningTables, orderItemModifiers, orderItems, orders, stations } from '../db/schema'
import type { TenantCtx } from '../db/tenant'
import { CH } from './channels'
import { badRequest, conflict, notFound } from './errors'
import { loadSettings } from './menu'

type ItemRow = typeof orderItems.$inferSelect

async function modifiersFor(ctx: TenantCtx, itemIds: string[]) {
  const mods = itemIds.length
    ? await ctx.tx.select().from(orderItemModifiers).where(inArray(orderItemModifiers.orderItemId, itemIds))
    : []
  const map = new Map<string, { group: string; name: string }[]>()
  for (const m of mods) map.set(m.orderItemId, [...(map.get(m.orderItemId) ?? []), { group: m.groupNameSnapshot, name: m.nameSnapshot }])
  return map
}

/**
 * Tickets vivos de cocina: un ticket = ítems de una orden enviados juntos
 * (send_batch_id) a una estación. Se muestra mientras tenga algo por preparar;
 * los ítems listos del mismo ticket se incluyen para dar contexto.
 */
export async function getTickets(ctx: TenantCtx, stationId?: string) {
  const settings = await loadSettings(ctx)
  const conds = [inArray(orderItems.status, ['sent', 'preparing', 'ready']), isNotNull(orderItems.sendBatchId), eq(orders.status, 'open')]
  if (stationId) conds.push(eq(orderItems.stationId, stationId))
  const rows = await ctx.tx
    .select({ item: orderItems, order: orders, tableLabel: diningTables.label })
    .from(orderItems)
    .innerJoin(orders, and(eq(orders.id, orderItems.orderId), eq(orders.tenantId, orderItems.tenantId)))
    .leftJoin(diningTables, and(eq(diningTables.id, orders.tableId), eq(diningTables.tenantId, orders.tenantId)))
    .where(and(...conds))
    .orderBy(asc(orderItems.sentAt), asc(orderItems.createdAt))
  const mods = await modifiersFor(ctx, rows.map((r) => r.item.id))

  const tickets = new Map<string, { key: string; rows: typeof rows }>()
  for (const r of rows) {
    const key = `${r.item.sendBatchId}:${r.item.stationId}`
    tickets.set(key, { key, rows: [...(tickets.get(key)?.rows ?? []), r] })
  }
  const now = Date.now()
  return {
    thresholds: settings.kitchenThresholds,
    serverTime: new Date(now).toISOString(),
    tickets: [...tickets.values()]
      .filter((t) => t.rows.some((r) => r.item.status === 'sent' || r.item.status === 'preparing'))
      .map((t) => {
        const first = t.rows[0]!
        const sentAt = first.item.sentAt!
        // El reloj de un curso retenido arranca cuando lo disparan
        const firedMs = Math.max(0, ...t.rows.map((r) => r.item.firedAt?.getTime() ?? 0))
        const startedAt = firedMs > sentAt.getTime() ? new Date(firedMs) : sentAt
        const ageMin = (now - startedAt.getTime()) / 60000
        return {
          batchId: first.item.sendBatchId!,
          stationId: first.item.stationId,
          orderId: first.order.id,
          orderNumber: first.order.number,
          channel: first.order.channel,
          tableLabel: first.tableLabel,
          sentAt: sentAt.toISOString(),
          startedAt: startedAt.toISOString(),
          ageSeconds: Math.floor(ageMin * 60),
          urgency: ageMin >= settings.kitchenThresholds.lateMin ? 'late' : ageMin >= settings.kitchenThresholds.warnMin ? 'warn' : 'ok',
          allHeld: t.rows.every((r) => r.item.held),
          items: t.rows.map((r) => ({
            id: r.item.id,
            name: r.item.nameSnapshot,
            qty: r.item.qty,
            modifiers: mods.get(r.item.id) ?? [],
            notes: r.item.notes,
            seat: r.item.seat,
            course: r.item.course,
            held: r.item.held,
            status: r.item.status
          }))
        }
      })
  }
}

const ALLOWED: Record<string, string[]> = {
  preparing: ['sent'],
  ready: ['sent', 'preparing']
}

function emitStatus(ctx: TenantCtx, items: ItemRow[], status: string, type = 'item.status_changed', extra: Record<string, unknown> = {}) {
  const byOrder = new Map<string, ItemRow[]>()
  for (const i of items) byOrder.set(i.orderId, [...(byOrder.get(i.orderId) ?? []), i])
  for (const [orderId, its] of byOrder) {
    const stationIds = [...new Set(its.map((i) => i.stationId))]
    ctx.emit({
      type,
      orderId,
      channels: [CH.waiter, CH.dashboard, ...stationIds.map(CH.kitchen)],
      payload: { orderId, itemIds: its.map((i) => i.id), status, stationIds, ...extra }
    })
  }
}

/** Transición de ítems en cocina: sent → preparing → ready (se permite saltar a ready) */
export async function transitionItems(ctx: TenantCtx, itemIds: string[], to: 'preparing' | 'ready') {
  if (!itemIds.length) throw badRequest('no_items', 'No hay ítems')
  const rows = await ctx.tx.select().from(orderItems).where(inArray(orderItems.id, itemIds)).for('update')
  if (rows.length !== new Set(itemIds).size) throw notFound('Ítem')
  for (const r of rows) {
    if (!ALLOWED[to]!.includes(r.status)) {
      throw conflict('invalid_transition', `No se puede pasar de ${r.status} a ${to}`, { itemId: r.id, from: r.status, to })
    }
    if (r.held) throw conflict('item_held', 'El ítem pertenece a un curso retenido; dispáralo primero', { itemId: r.id })
  }
  const now = new Date()
  const updated = await ctx.tx
    .update(orderItems)
    .set(to === 'preparing' ? { status: 'preparing', preparingAt: now } : { status: 'ready', readyAt: now })
    .where(inArray(orderItems.id, itemIds))
    .returning()
  emitStatus(ctx, updated, to)
  return { itemIds: updated.map((i) => i.id), status: to }
}

/** Bump: marca listo todo lo pendiente del ticket en la estación */
export async function bumpTicket(ctx: TenantCtx, batchId: string, stationId?: string) {
  const conds = [eq(orderItems.sendBatchId, batchId), inArray(orderItems.status, ['sent', 'preparing']), eq(orderItems.held, false)]
  if (stationId) conds.push(eq(orderItems.stationId, stationId))
  const updated = await ctx.tx.update(orderItems).set({ status: 'ready', readyAt: new Date() }).where(and(...conds)).returning()
  if (!updated.length) throw conflict('nothing_to_bump', 'El ticket no tiene ítems pendientes')
  emitStatus(ctx, updated, 'ready', 'ticket.bumped', { batchId })
  return { batchId, itemIds: updated.map((i) => i.id), status: 'ready' }
}

/**
 * Recall: devuelve a "preparando" el último ticket marcado listo en la estación
 * (últimos 30 min y aún no entregado).
 */
export async function recallLast(ctx: TenantCtx, stationId: string) {
  const [last] = await ctx.tx
    .select()
    .from(orderItems)
    .where(
      and(
        eq(orderItems.stationId, stationId),
        eq(orderItems.status, 'ready'),
        sql`${orderItems.readyAt} > now() - interval '30 minutes'`
      )
    )
    .orderBy(desc(orderItems.readyAt))
    .limit(1)
  if (!last) throw conflict('nothing_to_recall', 'No hay tickets recientes para recuperar')
  const updated = await ctx.tx
    .update(orderItems)
    .set({ status: 'preparing', readyAt: null })
    .where(and(eq(orderItems.sendBatchId, last.sendBatchId!), eq(orderItems.stationId, stationId), eq(orderItems.status, 'ready')))
    .returning()
  emitStatus(ctx, updated, 'preparing', 'ticket.recalled', { batchId: last.sendBatchId })
  return { batchId: last.sendBatchId, itemIds: updated.map((i) => i.id), status: 'preparing' }
}

/** All-day: total vivo por plato y combinación de modificadores ("6 pastor, 2 sin cebolla") */
export async function allDay(ctx: TenantCtx, stationId?: string) {
  const conds = [inArray(orderItems.status, ['sent', 'preparing'])]
  if (stationId) conds.push(eq(orderItems.stationId, stationId))
  const rows = await ctx.tx.select().from(orderItems).where(and(...conds))
  const mods = await modifiersFor(ctx, rows.map((r) => r.id))
  const byProduct = new Map<
    string,
    { productId: string; name: string; stationId: string; qty: number; heldQty: number; variants: Map<string, { modifiers: string[]; qty: number }> }
  >()
  for (const r of rows) {
    const p =
      byProduct.get(r.productId) ??
      { productId: r.productId, name: r.nameSnapshot, stationId: r.stationId, qty: 0, heldQty: 0, variants: new Map() }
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

export async function listStations(ctx: TenantCtx) {
  return (await ctx.tx.select().from(stations).orderBy(asc(stations.sort))).map((s) => ({ id: s.id, name: s.name, sort: s.sort }))
}
