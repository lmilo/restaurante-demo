import { and, asc, eq, inArray, isNull } from 'drizzle-orm'
import type { TableState } from '../../shared/types'
import { diningTables, floors, orderItems, orders, payments, users } from '../db/schema'
import type { TenantCtx } from '../db/tenant'
import { CH } from './channels'
import { badRequest, conflict, notFound } from './errors'
import { loadSettings } from './menu'
import { computeTotals, createOrder, getOrderView, lockOrder, reopenBillIfRequested } from './orders'

/**
 * Estado derivado de la mesa, de mayor a menor prioridad:
 * pidio_cuenta > en_cocina (hay ítems enviados sin recoger) > ocupada > libre
 */
export function deriveTableState(order: { billRequestedAt: Date | null } | undefined, items: { status: string }[]): TableState {
  if (!order) return 'libre'
  if (order.billRequestedAt) return 'pidio_cuenta'
  if (items.some((i) => i.status === 'sent')) return 'en_cocina'
  return 'ocupada'
}

/** Ítems enviados (no retenidos) que pasaron lateMin sin recoger */
function overdueCount(items: { status: string; held: boolean; sentAt: Date | null; firedAt: Date | null }[], lateMin: number) {
  const limit = Date.now() - lateMin * 60000
  return items.filter((i) => {
    if (i.status !== 'sent' || i.held || !i.sentAt) return false
    const start = i.firedAt && i.firedAt > i.sentAt ? i.firedAt : i.sentAt
    return start.getTime() < limit
  }).length
}

/** Desde cuándo espera en cocina lo más viejo sin recoger (envío, o disparo si era un curso retenido) */
function kitchenSince(items: { status: string; held: boolean; sentAt: Date | null; firedAt: Date | null }[]) {
  const starts = items
    .filter((i) => i.status === 'sent' && !i.held && i.sentAt)
    .map((i) => (i.firedAt && i.firedAt > i.sentAt! ? i.firedAt : i.sentAt!).getTime())
  return starts.length ? new Date(Math.min(...starts)).toISOString() : null
}

/** Último envío a barra/cocina (o disparo de un curso retenido): el «hace cuánto no piden» del panel En vivo */
function lastSentAt(items: { status: string; sentAt: Date | null; firedAt: Date | null }[]) {
  const times = items
    .filter((i) => i.status === 'sent' || i.status === 'picked_up')
    .flatMap((i) => [i.sentAt, i.firedAt]).filter((d): d is Date => !!d).map((d) => d.getTime())
  return times.length ? new Date(Math.max(...times)).toISOString() : null
}

export async function listTables(ctx: TenantCtx) {
  const { lateMin } = (await loadSettings(ctx)).kitchenThresholds
  const floorRows = await ctx.tx.select().from(floors).orderBy(asc(floors.sort))
  const tables = await ctx.tx
    .select()
    .from(diningTables)
    .where(eq(diningTables.active, true))
    .orderBy(asc(diningTables.sort), asc(diningTables.label))
  // Mesas y cuentas en barra abiertas, con quien las abrió, en la misma consulta (sin N+1 por orden)
  const open = await ctx.tx
    .select({ order: orders, waiterName: users.name })
    .from(orders)
    .leftJoin(users, and(eq(users.id, orders.openedBy), eq(users.tenantId, orders.tenantId)))
    .where(and(eq(orders.status, 'open'), inArray(orders.channel, ['mesa', 'qr', 'barra'])))
    .orderBy(asc(orders.openedAt))
  const orderIds = open.map((o) => o.order.id)
  const items = orderIds.length ? await ctx.tx.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)) : []
  const pays = orderIds.length
    ? await ctx.tx.select().from(payments).where(and(inArray(payments.orderId, orderIds), isNull(payments.voidedAt)))
    : []

  const orderView = ({ order: o, waiterName }: (typeof open)[number]) => {
    const its = items.filter((i) => i.orderId === o.id)
    const totals = computeTotals(its, pays.filter((p) => p.orderId === o.id))
    return {
      id: o.id,
      number: o.number,
      channel: o.channel,
      guests: o.guests,
      openedAt: o.openedAt.toISOString(),
      openedBy: { id: o.openedBy, name: waiterName },
      billRequestedAt: o.billRequestedAt?.toISOString() ?? null,
      lastSentAt: lastSentAt(its),
      total: totals.total,
      balance: totals.balance,
      note: o.note,
      kitchenSince: kitchenSince(its),
      counts: {
        draft: its.filter((i) => i.status === 'draft').length,
        inKitchen: its.filter((i) => i.status === 'sent').length,
        pickedUp: its.filter((i) => i.status === 'picked_up').length,
        // Unidades (suma de qty): la tarjeta de cocina y el carrito cuentan platos, no líneas
        inKitchenQty: its.filter((i) => i.status === 'sent').reduce((n, i) => n + i.qty, 0),
        pickedUpQty: its.filter((i) => i.status === 'picked_up').reduce((n, i) => n + i.qty, 0),
        overdue: overdueCount(its, lateMin)
      }
    }
  }

  const byTable = new Map(open.filter((o) => o.order.channel === 'mesa' || o.order.channel === 'qr').map((o) => [o.order.tableId!, o]))
  const view = (t: typeof diningTables.$inferSelect) => {
    // Una mesa unida muestra el estado y la orden de la principal
    const ownerId = t.parentTableId ?? t.id
    const o = byTable.get(ownerId)
    const its = o ? items.filter((i) => i.orderId === o.order.id) : []
    return {
      id: t.id,
      floorId: t.floorId,
      label: t.label,
      seats: t.seats,
      shape: t.shape,
      posX: t.posX,
      posY: t.posY,
      parentTableId: t.parentTableId,
      qrToken: t.qrToken,
      state: deriveTableState(o?.order, its),
      order: o ? orderView(o) : null
    }
  }
  return {
    floors: floorRows.map((f) => ({ id: f.id, name: f.name, sort: f.sort })),
    tables: tables.map(view),
    /** Cuentas en barra abiertas (a nombre, sin mesa), de la más antigua a la más nueva */
    tabs: open
      .filter((o) => o.order.channel === 'barra')
      .map((o) => ({
        tabName: o.order.tabName!,
        state: deriveTableState(o.order, items.filter((i) => i.orderId === o.order.id)),
        order: orderView(o)
      }))
  }
}

export async function openTable(ctx: TenantCtx, tableId: string, input: { guests?: number | null; orderId?: string }) {
  return createOrder(ctx, { id: input.orderId, channel: 'mesa', tableId, guests: input.guests ?? null })
}

async function lockTable(ctx: TenantCtx, tableId: string) {
  const [t] = await ctx.tx.select().from(diningTables).where(eq(diningTables.id, tableId)).for('update')
  if (!t || !t.active) throw notFound('Mesa')
  return t
}

async function openOrderOf(ctx: TenantCtx, tableId: string) {
  const [o] = await ctx.tx.select().from(orders).where(and(eq(orders.tableId, tableId), eq(orders.status, 'open')))
  return o
}

/** Mueve la orden abierta de una mesa a otra libre. Las mesas unidas a la de origen se liberan */
export async function moveTable(ctx: TenantCtx, fromTableId: string, toTableId: string) {
  if (fromTableId === toTableId) throw badRequest('same_table', 'La mesa de origen y destino son la misma')
  // Bloqueo en orden de id para evitar interbloqueos entre movimientos cruzados
  const [a, b] = [fromTableId, toTableId].sort()
  await lockTable(ctx, a!)
  await lockTable(ctx, b!)
  const to = (await ctx.tx.select().from(diningTables).where(eq(diningTables.id, toTableId)))[0]!
  if (to.parentTableId) throw conflict('table_merged', 'La mesa destino está unida a otra')
  const order = await openOrderOf(ctx, fromTableId)
  if (!order) throw conflict('table_free', 'La mesa de origen no tiene orden abierta')
  if (await openOrderOf(ctx, toTableId)) throw conflict('table_occupied', 'La mesa destino ya está ocupada')

  await ctx.tx.update(orders).set({ tableId: toTableId }).where(eq(orders.id, order.id))
  await ctx.tx.update(diningTables).set({ parentTableId: null }).where(eq(diningTables.parentTableId, fromTableId))
  ctx.emit({
    type: 'table.moved',
    orderId: order.id,
    channels: [CH.waiter, CH.cashier, 'kitchen'],
    payload: { orderId: order.id, fromTableId, toTableId }
  })
  return getOrderView(ctx, order.id)
}

/**
 * Une mesas a una principal. Si una mesa unida tenía orden abierta, sus ítems
 * pasan a la orden de la principal y su orden queda anulada con motivo (o, si la
 * principal estaba libre, la orden simplemente cambia de mesa).
 */
export async function mergeTables(ctx: TenantCtx, targetTableId: string, tableIds: string[]) {
  const sources = [...new Set(tableIds)].filter((id) => id !== targetTableId)
  if (sources.length === 0) throw badRequest('no_tables', 'Indica al menos una mesa para unir')
  for (const id of [targetTableId, ...sources].sort()) await lockTable(ctx, id)
  const target = (await ctx.tx.select().from(diningTables).where(eq(diningTables.id, targetTableId)))[0]!
  if (target.parentTableId) throw conflict('table_merged', 'La mesa principal está unida a otra')

  let targetOrder = await openOrderOf(ctx, targetTableId)
  const movedItems: string[] = []
  for (const sourceId of sources) {
    const source = (await ctx.tx.select().from(diningTables).where(eq(diningTables.id, sourceId)))[0]!
    if (source.parentTableId && source.parentTableId !== targetTableId) {
      throw conflict('table_merged', `La mesa ${source.label} ya está unida a otra`)
    }
    const children = await ctx.tx.select({ id: diningTables.id }).from(diningTables).where(eq(diningTables.parentTableId, sourceId))
    if (children.length) throw conflict('table_is_parent', `La mesa ${source.label} es principal de otras mesas`)
    const sourceOrder = await openOrderOf(ctx, sourceId)
    if (sourceOrder) {
      await lockOrder(ctx, sourceOrder.id)
      if (!targetOrder) {
        await ctx.tx.update(orders).set({ tableId: targetTableId }).where(eq(orders.id, sourceOrder.id))
        targetOrder = { ...sourceOrder, tableId: targetTableId }
      } else {
        const [pay] = await ctx.tx
          .select()
          .from(payments)
          .where(and(eq(payments.orderId, sourceOrder.id), isNull(payments.voidedAt)))
          .limit(1)
        if (pay) throw conflict('order_has_payments', `La orden de la mesa ${source.label} ya tiene pagos`)
        const moved = await ctx.tx
          .update(orderItems)
          .set({ orderId: targetOrder.id })
          .where(eq(orderItems.orderId, sourceOrder.id))
          .returning({ id: orderItems.id })
        movedItems.push(...moved.map((m) => m.id))
        await ctx.tx
          .update(orders)
          .set({ status: 'void', voidedAt: new Date(), voidedBy: ctx.actorId, voidReason: `unida a la mesa ${target.label}`, closedAt: new Date() })
          .where(eq(orders.id, sourceOrder.id))
      }
    }
    await ctx.tx.update(diningTables).set({ parentTableId: targetTableId }).where(eq(diningTables.id, sourceId))
  }
  // La cuenta que el cliente ya vio cambió de valor: se reabre igual que al agregar platos
  if (targetOrder && movedItems.length) await reopenBillIfRequested(ctx, targetOrder, 'merged')
  ctx.emit({
    type: 'table.merged',
    orderId: targetOrder?.id ?? null,
    channels: [CH.waiter, CH.cashier, 'kitchen'],
    payload: { targetTableId, tableIds: sources, orderId: targetOrder?.id ?? null, itemIds: movedItems }
  })
  return listTables(ctx)
}

/** Separa las mesas unidas a esta principal */
export async function unmergeTables(ctx: TenantCtx, targetTableId: string) {
  await lockTable(ctx, targetTableId)
  const freed = await ctx.tx
    .update(diningTables)
    .set({ parentTableId: null })
    .where(eq(diningTables.parentTableId, targetTableId))
    .returning({ id: diningTables.id })
  ctx.emit({
    type: 'table.unmerged',
    channels: [CH.waiter, CH.cashier],
    payload: { targetTableId, tableIds: freed.map((f) => f.id) }
  })
  return listTables(ctx)
}

