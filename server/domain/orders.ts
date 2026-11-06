import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { CompReason, ItemStatus, OrderChannel, Role } from '../../shared/types'
import {
  diningTables,
  locations,
  orderItemModifiers,
  orderItems,
  orders,
  paymentAllocations,
  payments,
  products,
  quickNotes,
  users
} from '../db/schema'
import { nextCounter, uuidv7, type TenantCtx } from '../db/tenant'
import { CH } from './channels'
import { DomainError, badRequest, conflict, notFound } from './errors'
import { availability, loadModifierTree, loadSettings } from './menu'
import { lineAmounts } from './money'

export const BILLABLE: ItemStatus[] = ['sent', 'picked_up']

/** Unidades vivas por orden: freno a un teclado atascado o un doble toque (qty por línea ya es ≤ 50) */
export const MAX_UNITS_PER_ORDER = 300

type OrderRow = typeof orders.$inferSelect
type ItemRow = typeof orderItems.$inferSelect

export interface NewItemInput {
  id?: string
  productId: string
  qty: number
  modifierIds?: string[]
  notes?: string | null
  quickNoteIds?: string[]
  allergyNote?: string | null
  hasAllergy?: boolean
  course?: number
  seat?: number | null
  hold?: boolean
  /** Cortesía desde que se agrega (la mesera la marca en la carta) */
  comp?: CompInput | null
}

export interface CompInput {
  reason: CompReason
  /** Obligatorio con «otro» (mínimo 3 caracteres) */
  note?: string | null
}

/** Estados en que una línea puede pasar a cortesía o dejar de serlo */
const COMPABLE: ItemStatus[] = ['draft', 'sent', 'picked_up']

// ---------------------------------------------------------------- lectura

export async function lockOrder(ctx: TenantCtx, orderId: string): Promise<OrderRow> {
  const [o] = await ctx.tx.select().from(orders).where(eq(orders.id, orderId)).for('update')
  if (!o) throw notFound('Orden')
  return o
}

export function assertOpen(o: OrderRow) {
  if (o.status !== 'open') throw conflict('order_not_open', 'La orden no está abierta', { status: o.status })
}

export function kitchenState(items: Pick<ItemRow, 'status'>[]) {
  const live = items.filter((i) => i.status !== 'void' && i.status !== 'rejected_sold_out')
  if (live.length === 0) return 'sin_items' as const
  if (live.some((i) => i.status === 'sent')) return 'en_cocina' as const
  if (live.every((i) => i.status === 'draft')) return 'borrador' as const
  if (live.some((i) => i.status === 'draft')) return 'con_borrador' as const
  return 'recogido' as const
}

export function computeTotals(items: ItemRow[], paymentRows: { amount: number; tipAmount: number }[]) {
  const billable = items.filter((i) => BILLABLE.includes(i.status))
  const total = billable.reduce((a, i) => a + i.lineTotal, 0)
  const tax = billable.reduce((a, i) => a + i.taxAmount, 0)
  const paid = paymentRows.reduce((a, p) => a + p.amount, 0)
  const tips = paymentRows.reduce((a, p) => a + p.tipAmount, 0)
  // Borradores aún no enviados: no se cobran, pero la mesera ve cuánto suman
  const draftTotal = items.filter((i) => i.status === 'draft').reduce((a, i) => a + i.lineTotal, 0)
  // Cortesías: van en $0 en el total; aquí se cuentan a precio de carta para mostrarlas aparte
  const comped = billable.filter((i) => i.compReason)
  const comps = { count: comped.reduce((a, i) => a + i.qty, 0), value: comped.reduce((a, i) => a + (i.compValue ?? 0), 0) }
  return { subtotal: total - tax, tax, total, paid, tips, balance: total - paid, draftTotal, comps }
}

export async function loadOrderParts(ctx: TenantCtx, orderId: string) {
  const items = await ctx.tx
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.createdAt), asc(orderItems.id))
  const itemIds = items.map((i) => i.id)
  const mods = itemIds.length
    ? await ctx.tx.select().from(orderItemModifiers).where(inArray(orderItemModifiers.orderItemId, itemIds))
    : []
  const pays = await ctx.tx
    .select()
    .from(payments)
    .where(and(eq(payments.orderId, orderId), isNull(payments.voidedAt)))
    .orderBy(asc(payments.createdAt))
  const allocs = pays.length
    ? await ctx.tx
        .select()
        .from(paymentAllocations)
        .where(inArray(paymentAllocations.paymentId, pays.map((p) => p.id)))
    : []
  return { items, mods, pays, allocs }
}

export async function getOrderView(ctx: TenantCtx, orderId: string) {
  const [o] = await ctx.tx.select().from(orders).where(eq(orders.id, orderId))
  if (!o) throw notFound('Orden')
  const table = o.tableId
    ? (await ctx.tx.select().from(diningTables).where(eq(diningTables.id, o.tableId)))[0]
    : undefined
  const { items, mods, pays, allocs } = await loadOrderParts(ctx, orderId)
  const totals = computeTotals(items, pays)
  const paidByItem = new Map<string, number>()
  for (const a of allocs) paidByItem.set(a.orderItemId, (paidByItem.get(a.orderItemId) ?? 0) + a.amount)
  const compByIds = [...new Set(items.map((i) => i.compBy).filter((x): x is string => !!x))]
  const compNames = new Map(
    compByIds.length ? (await ctx.tx.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, compByIds))).map((u) => [u.id, u.name]) : []
  )

  const [opener] = await ctx.tx.select({ name: users.name }).from(users).where(eq(users.id, o.openedBy))
  const openedByName = opener?.name

  return {
    id: o.id,
    number: o.number,
    channel: o.channel,
    status: o.status,
    tableId: o.tableId,
    tableLabel: table?.label ?? null,
    tabName: o.tabName,
    guests: o.guests,
    note: o.note,
    version: o.version,
    openedBy: o.openedBy,
    openedByName: openedByName ?? null,
    openedAt: o.openedAt.toISOString(),
    billRequestedAt: o.billRequestedAt?.toISOString() ?? null,
    closedAt: o.closedAt?.toISOString() ?? null,
    voidReason: o.voidReason,
    kitchenState: kitchenState(items),
    paymentState: totals.total === 0 ? 'sin_cargos' : totals.balance <= 0 ? 'pagada' : totals.paid > 0 ? 'parcial' : 'pendiente',
    totals,
    items: items.map((i) => ({
      id: i.id,
      productId: i.productId,
      name: i.nameSnapshot,
      unitPrice: i.unitPriceSnapshot,
      qty: i.qty,
      modifiers: mods
        .filter((m) => m.orderItemId === i.id)
        .map((m) => ({ id: m.modifierId, groupId: m.groupId, group: m.groupNameSnapshot, name: m.nameSnapshot, priceDelta: m.priceDeltaSnapshot })),
      lineTotal: i.lineTotal,
      taxCode: i.taxCodeSnapshot,
      taxRateBps: i.taxRateBps,
      taxAmount: i.taxAmount,
      notes: i.notes,
      quickNotes: i.quickNotes,
      allergy: i.hasAllergy ? { note: i.allergyNote } : null,
      course: i.course,
      seat: i.seat,
      held: i.held,
      status: i.status,
      stationId: i.stationId,
      sendBatchId: i.sendBatchId,
      paidAmount: paidByItem.get(i.id) ?? 0,
      comp: i.compReason
        ? { reason: i.compReason as CompReason, note: i.compNote, value: i.compValue ?? 0, byId: i.compBy, byName: compNames.get(i.compBy!) ?? null, at: i.compAt?.toISOString() ?? null }
        : null,
      sentAt: i.sentAt?.toISOString() ?? null,
      firedAt: i.firedAt?.toISOString() ?? null,
      pickedUpAt: i.pickedUpAt?.toISOString() ?? null,
      voidReason: i.voidReason
    })),
    payments: pays.map((p) => ({
      id: p.id,
      chargeId: p.chargeId,
      splitKind: p.splitKind,
      method: p.method,
      amount: p.amount,
      tipAmount: p.tipAmount,
      receivedAmount: p.receivedAmount,
      changeAmount: p.changeAmount,
      reference: p.reference,
      createdAt: p.createdAt.toISOString()
    }))
  }
}

export type OrderView = Awaited<ReturnType<typeof getOrderView>>

// ---------------------------------------------------------------- escritura

export async function defaultLocationId(ctx: TenantCtx) {
  const [loc] = await ctx.tx.select().from(locations).limit(1)
  if (!loc) throw new DomainError(500, 'no_location', 'El tenant no tiene sede')
  return loc.id
}

export async function createOrder(
  ctx: TenantCtx,
  input: { id?: string; channel: OrderChannel; tableId?: string | null; guests?: number | null; note?: string | null; tabName?: string | null }
) {
  if (input.id) {
    const [existing] = await ctx.tx.select().from(orders).where(eq(orders.id, input.id))
    if (existing) {
      // Un reintento legítimo repite la misma mesa y canal; si difieren es una colisión de id y no se debe responder otra orden como si fuera la pedida
      if (existing.channel !== input.channel || (existing.tableId ?? null) !== (input.tableId ?? null)) {
        throw conflict('order_id_mismatch', 'Ese id de orden ya existe con otra mesa o canal')
      }
      return getOrderView(ctx, existing.id)
    }
  }
  // El canal `qr` es una orden de mesa abierta por el cliente: lleva mesa igual que `mesa`
  const atTable = input.channel === 'mesa' || input.channel === 'qr'
  if (atTable && !input.tableId) throw badRequest('table_required', 'Una orden de mesa necesita tableId')
  if (!atTable && input.tableId) throw badRequest('table_not_allowed', 'Solo las órdenes de mesa llevan tableId')
  const tabName = input.tabName?.trim().normalize('NFC') || null
  if (input.channel === 'barra' && !tabName) throw badRequest('tab_name_required', 'Una cuenta en barra necesita el nombre del cliente')
  if (input.channel !== 'barra' && tabName) throw badRequest('tab_name_not_allowed', 'Solo las cuentas en barra llevan nombre')
  if (tabName) {
    const [same] = await ctx.tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.status, 'open'), sql`lower(btrim(${orders.tabName})) = lower(${tabName})`))
    if (same) throw conflict('tab_name_taken', `Ya hay una cuenta abierta a nombre de ${tabName}`, { orderId: same.id })
  }

  if (input.tableId) {
    const [table] = await ctx.tx.select().from(diningTables).where(eq(diningTables.id, input.tableId)).for('update')
    if (!table || !table.active) throw notFound('Mesa')
    if (table.parentTableId) {
      throw conflict('table_merged', 'La mesa está unida a otra; abre la orden en la mesa principal', {
        parentTableId: table.parentTableId
      })
    }
    const [open] = await ctx.tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.tableId, table.id), eq(orders.status, 'open')))
    if (open) throw conflict('table_occupied', 'La mesa ya tiene una orden abierta', { orderId: open.id })
  }

  const id = input.id ?? uuidv7()
  await ctx.tx.insert(orders).values({
    id,
    tenantId: ctx.tenantId,
    locationId: await defaultLocationId(ctx),
    number: await nextCounter(ctx.tx, ctx.tenantId, 'order_number'),
    tableId: input.tableId ?? null,
    channel: input.channel,
    tabName,
    guests: input.guests ?? null,
    note: input.note?.trim() || null,
    openedBy: ctx.actorId!
  })
  ctx.emit({
    type: 'order.opened',
    orderId: id,
    channels: [CH.waiter, CH.cashier, CH.dashboard],
    payload: { orderId: id, tableId: input.tableId ?? null, channel: input.channel }
  })
  return getOrderView(ctx, id)
}

/** Valida min/max de cada grupo del producto y que los modificadores le pertenezcan */
export function validateModifiers(
  productName: string,
  groups: { id: string; name: string; minSelect: number; maxSelect: number; modifiers: { id: string }[] }[],
  chosen: string[]
) {
  const unique = [...new Set(chosen)]
  const allowed = new Map(groups.flatMap((g) => g.modifiers.map((m) => [m.id, g.id] as const)))
  const foreign = unique.filter((id) => !allowed.has(id))
  if (foreign.length) {
    throw badRequest('invalid_modifier', `Modificadores que no aplican a ${productName}`, { modifierIds: foreign })
  }
  for (const g of groups) {
    const n = unique.filter((id) => allowed.get(id) === g.id).length
    if (n < g.minSelect || n > g.maxSelect) {
      const need =
        g.minSelect === g.maxSelect ? `elige ${g.minSelect}` : n < g.minSelect ? `elige al menos ${g.minSelect}` : `elige máximo ${g.maxSelect}`
      throw badRequest('modifier_group_selection', `${productName}: ${need} de "${g.name}"`, {
        groupId: g.id,
        min: g.minSelect,
        max: g.maxSelect,
        selected: n
      })
    }
  }
  return unique
}

/**
 * Agrega ítems en borrador. No rechaza agotados: eso se decide al enviar, para
 * que un pedido armado sin conexión no se pierda (vuelve como rejected_sold_out).
 * Un ítem con `id` ya existente se ignora (reintento seguro desde la cola offline).
 */
export async function addItems(ctx: TenantCtx, orderId: string, items: NewItemInput[]) {
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  if (items.length === 0) throw badRequest('no_items', 'No hay ítems para agregar')

  const clientIds = items.map((i) => i.id).filter((x): x is string => !!x)
  const existing = clientIds.length
    ? await ctx.tx.select({ id: orderItems.id, orderId: orderItems.orderId }).from(orderItems).where(inArray(orderItems.id, clientIds))
    : []
  if (existing.some((e) => e.orderId !== orderId)) throw conflict('item_id_taken', 'Un id de ítem ya pertenece a otra orden')
  const skip = new Set(existing.map((e) => e.id))
  const fresh = items.filter((i) => !i.id || !skip.has(i.id))

  const productIds = [...new Set(fresh.map((i) => i.productId))]
  const prods = productIds.length ? await ctx.tx.select().from(products).where(inArray(products.id, productIds)) : []
  const byId = new Map(prods.map((p) => [p.id, p]))
  const tree = await loadModifierTree(ctx, productIds)
  const noteIds = [...new Set(fresh.flatMap((i) => i.quickNoteIds ?? []))]
  const notes = noteIds.length
    ? await ctx.tx.select().from(quickNotes).where(and(inArray(quickNotes.id, noteIds), eq(quickNotes.active, true)))
    : []

  const live = await ctx.tx
    .select({ qty: orderItems.qty })
    .from(orderItems)
    .where(and(eq(orderItems.orderId, orderId), inArray(orderItems.status, ['draft', 'sent', 'picked_up'])))
  const units = live.reduce((a, i) => a + i.qty, 0) + fresh.reduce((a, i) => a + (Number.isInteger(i.qty) ? i.qty : 0), 0)
  if (units > MAX_UNITS_PER_ORDER) {
    throw conflict('order_too_large', `La orden superaría ${MAX_UNITS_PER_ORDER} unidades; divide la cuenta`, { units, max: MAX_UNITS_PER_ORDER })
  }

  const created: string[] = []
  for (const input of fresh) {
    const p = byId.get(input.productId)
    if (!p || !p.isAvailable) throw badRequest('invalid_product', 'Producto inexistente o retirado de la carta', { productId: input.productId })
    if (!Number.isInteger(input.qty) || input.qty < 1 || input.qty > 50) throw badRequest('invalid_qty', 'Cantidad inválida')
    const groups = tree.get(p.id) ?? []
    const modIds = validateModifiers(p.name, groups, input.modifierIds ?? [])
    const chosen = groups.flatMap((g) => g.modifiers.filter((m) => modIds.includes(m.id)).map((m) => ({ ...m, group: g })))
    const amounts = lineAmounts(p.price, chosen.map((m) => m.priceDelta), input.qty, p.taxCode)
    if (amounts.unitWithMods < 0) {
      throw badRequest('negative_price', `Los descuentos elegidos dejan ${p.name} con precio negativo`, { productId: p.id })
    }
    const itemNotes = (input.quickNoteIds ?? []).map((nid) => {
      const n = notes.find((x) => x.id === nid)
      if (!n || !quickNoteApplies(n, p)) throw badRequest('invalid_quick_note', `Nota rápida que no aplica a ${p.name}`, { quickNoteId: nid })
      return n
    })
    const allergyNote = input.allergyNote?.trim() || null
    const comp = input.comp ? checkComp(input.comp) : null
    const id = input.id ?? uuidv7()
    await ctx.tx.insert(orderItems).values({
      id,
      tenantId: ctx.tenantId,
      orderId,
      productId: p.id,
      nameSnapshot: p.name,
      unitPriceSnapshot: p.price,
      qty: input.qty,
      taxCodeSnapshot: p.taxCode,
      taxRateBps: amounts.taxRateBps,
      lineTotal: comp ? 0 : amounts.lineTotal,
      taxAmount: comp ? 0 : amounts.taxAmount,
      ...(comp ? { compReason: comp.reason, compNote: comp.note, compBy: ctx.actorId!, compAt: new Date(), compValue: amounts.lineTotal } : {}),
      notes: input.notes?.trim() || null,
      quickNotes: [...new Set(itemNotes.map((n) => n.text))],
      hasAllergy: input.hasAllergy ?? allergyNote !== null,
      allergyNote,
      course: input.course ?? 1,
      seat: input.seat ?? null,
      held: input.hold ?? false,
      stationId: p.stationId,
      createdBy: ctx.actorId!
    })
    if (chosen.length) {
      await ctx.tx.insert(orderItemModifiers).values(
        chosen.map((m) => ({
          tenantId: ctx.tenantId,
          orderItemId: id,
          modifierId: m.id,
          groupId: m.group.id,
          groupNameSnapshot: m.group.name,
          nameSnapshot: m.name,
          priceDeltaSnapshot: m.priceDelta
        }))
      )
    }
    created.push(id)
  }
  await bumpVersion(ctx, orderId)
  if (created.length) {
    ctx.emit({ type: 'order.items_added', orderId, channels: [CH.waiter], payload: { orderId, itemIds: created, ...otherOwner(ctx, order) } })
  }
  const billReopened = created.length ? await reopenBillIfRequested(ctx, order, 'items_added') : false
  return { itemIds: created, skipped: [...skip], billReopened, order: await getOrderView(ctx, orderId) }
}

/** Una nota rápida aplica a toda la carta, a la categoría del producto o al producto */
export function quickNoteApplies(
  n: { scope: string; categoryId: string | null; productId: string | null },
  p: { id: string; categoryId: string }
) {
  return n.scope === 'global' || (n.scope === 'category' && n.categoryId === p.categoryId) || (n.scope === 'product' && n.productId === p.id)
}

/**
 * Las órdenes no tienen dueño exclusivo (en un bar pequeño las meseras se cubren), pero quien toca una orden
 * abierta por otra persona queda en el rastro: order_events ya guarda el actor y este fragmento marca el evento.
 */
function otherOwner(ctx: TenantCtx, order: Pick<OrderRow, 'openedBy'>) {
  return order.openedBy !== ctx.actorId ? { byOther: true, openedBy: order.openedBy } : {}
}

async function bumpVersion(ctx: TenantCtx, orderId: string) {
  await ctx.tx.update(orders).set({ version: sql`${orders.version} + 1` }).where(eq(orders.id, orderId))
}

/**
 * La pre-cuenta que el cliente ya vio deja de ser válida si cambia lo facturable:
 * se limpia billRequestedAt y se avisa a mesera y caja para que la pidan de nuevo.
 */
export async function reopenBillIfRequested(ctx: TenantCtx, order: OrderRow, trigger: 'items_added' | 'sent' | 'uncomp' | 'merged') {
  if (!order.billRequestedAt) return false
  await ctx.tx.update(orders).set({ billRequestedAt: null }).where(eq(orders.id, order.id))
  ctx.emit({
    type: 'order.bill_reopened',
    orderId: order.id,
    channels: [CH.waiter, CH.cashier],
    payload: { orderId: order.id, tableId: order.tableId, trigger }
  })
  return true
}

/**
 * Envía a cocina los borradores (todos o `itemIds`).
 *
 * Bloquea los productos involucrados en orden de id (sin interbloqueos entre
 * envíos concurrentes) y descuenta porciones en la misma transacción: dos
 * meseras no pueden vender la última porción a la vez. Un ítem sin
 * disponibilidad suficiente queda `rejected_sold_out` y se avisa a la mesera.
 */
export async function sendOrder(
  ctx: TenantCtx,
  orderId: string,
  opts: { itemIds?: string[]; holdCourses?: number[] } = {}
) {
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  if (opts.itemIds?.length) {
    // Un id que no es de esta orden es un error del cliente; uno ya enviado sí se tolera (reintento de la cola offline)
    const known = new Set(
      (await ctx.tx.select({ id: orderItems.id }).from(orderItems).where(and(eq(orderItems.orderId, orderId), inArray(orderItems.id, opts.itemIds)))).map((r) => r.id)
    )
    const unknown = opts.itemIds.filter((id) => !known.has(id))
    if (unknown.length) throw badRequest('unknown_items', 'Hay ítems que no pertenecen a esta orden', { itemIds: unknown })
  }
  const drafts = (
    await ctx.tx
      .select()
      .from(orderItems)
      .where(and(eq(orderItems.orderId, orderId), eq(orderItems.status, 'draft')))
      .orderBy(asc(orderItems.createdAt), asc(orderItems.id))
  ).filter((i) => !opts.itemIds || opts.itemIds.includes(i.id))

  const batchId = uuidv7()
  if (drafts.length === 0) {
    return { orderId, batchId: null, sent: [] as string[], rejected: [], billReopened: false, order: await getOrderView(ctx, orderId) }
  }

  const productIds = [...new Set(drafts.map((d) => d.productId))].sort()
  const locked = await ctx.tx
    .select()
    .from(products)
    .where(inArray(products.id, productIds))
    .orderBy(asc(products.id))
    .for('update')
  const stock = new Map(locked.map((p) => [p.id, { ...p }]))
  const now = new Date()

  const sent: ItemRow[] = []
  const rejected: { itemId: string; productId: string; reason: string; portionsLeft?: number | null }[] = []
  for (const item of drafts) {
    const p = stock.get(item.productId)!
    const a = availability(p, now)
    const enough = p.portionsLeft === null || p.portionsLeft >= item.qty
    if (!a.available || !enough) {
      // Con porciones pero no las suficientes: motivo propio y cuántas quedan, para que la mesera ajuste la cantidad
      const short = a.available && !enough
      rejected.push({
        itemId: item.id,
        productId: item.productId,
        reason: short ? 'portions_insufficient' : (a.unavailableReason ?? 'portions_exhausted'),
        portionsLeft: p.portionsLeft
      })
      continue
    }
    if (p.portionsLeft !== null) p.portionsLeft -= item.qty
    sent.push(item)
  }

  const changedProducts = locked.filter((orig) => orig.portionsLeft !== stock.get(orig.id)!.portionsLeft)
  for (const orig of changedProducts) {
    await ctx.tx
      .update(products)
      .set({ portionsLeft: stock.get(orig.id)!.portionsLeft, updatedAt: now })
      .where(eq(products.id, orig.id))
  }

  const holdCourses = new Set(opts.holdCourses ?? [])
  for (const item of sent) {
    await ctx.tx
      .update(orderItems)
      .set({ status: 'sent', sentAt: now, sendBatchId: batchId, held: item.held || holdCourses.has(item.course) })
      .where(eq(orderItems.id, item.id))
  }
  if (rejected.length) {
    await ctx.tx
      .update(orderItems)
      .set({ status: 'rejected_sold_out', voidReason: 'agotado al enviar' })
      .where(inArray(orderItems.id, rejected.map((r) => r.itemId)))
  }
  await bumpVersion(ctx, orderId)
  const billReopened = sent.length ? await reopenBillIfRequested(ctx, order, 'sent') : false

  if (sent.length) {
    const stationIds = [...new Set(sent.map((i) => i.stationId))]
    ctx.emit({
      type: 'order.sent',
      orderId,
      channels: [CH.waiter, CH.cashier, CH.dashboard, ...stationIds.map(CH.kitchen)],
      payload: { orderId, tableId: order.tableId, batchId, itemIds: sent.map((i) => i.id), stationIds }
    })
  }
  if (rejected.length) {
    ctx.emit({
      type: 'item.rejected_sold_out',
      orderId,
      channels: [CH.waiter],
      payload: { orderId, tableId: order.tableId, itemIds: rejected.map((r) => r.itemId), productIds: rejected.map((r) => r.productId) }
    })
  }
  if (changedProducts.length) {
    ctx.emit({
      type: 'product.availability_changed',
      channels: [CH.menu, CH.waiter, 'kitchen'],
      payload: { products: changedProducts.map((p) => ({ id: p.id, ...availability(stock.get(p.id)!, now) })) }
    })
  }

  return {
    orderId,
    batchId: sent.length ? batchId : null,
    sent: sent.map((i) => i.id),
    rejected,
    billReopened,
    order: await getOrderView(ctx, orderId)
  }
}

/** Dispara un curso retenido: cocina ya puede prepararlo */
export async function fireCourse(ctx: TenantCtx, orderId: string, course: number) {
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  const fired = await ctx.tx
    .update(orderItems)
    .set({ held: false, firedAt: new Date() })
    .where(
      and(
        eq(orderItems.orderId, orderId),
        eq(orderItems.course, course),
        eq(orderItems.held, true),
        inArray(orderItems.status, ['draft', 'sent'])
      )
    )
    .returning()
  if (fired.length) {
    await bumpVersion(ctx, orderId)
    const stationIds = [...new Set(fired.filter((i) => i.status === 'sent').map((i) => i.stationId))]
    ctx.emit({
      type: 'order.course_fired',
      orderId,
      channels: [CH.waiter, ...stationIds.map(CH.kitchen)],
      payload: { orderId, course, itemIds: fired.map((i) => i.id), stationIds }
    })
  }
  return { orderId, course, itemIds: fired.map((i) => i.id), order: await getOrderView(ctx, orderId) }
}

/**
 * Devuelve al contador las porciones de ítems enviados que se anulan (lo recogido ya
 * se sirvió y no vuelve). Un solo camino para anular ítem y anular orden.
 */
async function releasePortions(ctx: TenantCtx, items: Pick<ItemRow, 'status' | 'productId' | 'qty'>[]) {
  const back = new Map<string, number>()
  for (const i of items) if (i.status === 'sent') back.set(i.productId, (back.get(i.productId) ?? 0) + i.qty)
  if (!back.size) return
  const locked = await ctx.tx
    .select()
    .from(products)
    .where(inArray(products.id, [...back.keys()].sort()))
    .orderBy(asc(products.id))
    .for('update')
  const now = new Date()
  const changed: (typeof products.$inferSelect)[] = []
  for (const p of locked) {
    if (p.portionsLeft === null) continue
    const [row] = await ctx.tx
      .update(products)
      .set({ portionsLeft: p.portionsLeft + back.get(p.id)!, updatedAt: now })
      .where(eq(products.id, p.id))
      .returning()
    changed.push(row!)
  }
  if (changed.length) {
    ctx.emit({
      type: 'product.availability_changed',
      channels: [CH.menu, CH.waiter, 'kitchen'],
      payload: { products: changed.map((p) => ({ id: p.id, ...availability(p, now) })) }
    })
  }
}

export interface VoidItemOptions {
  /** Rol de quien anula: la mesera necesita aprobación para anular lo ya servido */
  role?: Role
  /** Admin o cajero que aprobó con su PIN (verificado por el handler) */
  approvedBy?: string | null
}

/** Roles que anulan lo servido sin aprobación y que pueden aprobar a una mesera */
export const VOID_APPROVER_ROLES: Role[] = ['admin', 'cajero']

/**
 * Anula un ítem con motivo. Si cocina no lo había entregado, devuelve la porción.
 * - Lo ya servido (`picked_up`) solo lo anula admin o cajero, o la mesera con su aprobación:
 *   cobrar en efectivo y anular lo servido es el fraude clásico de POS.
 * - Si la cuenta tiene abonos, el total no puede quedar por debajo de lo pagado
 *   (la orden quedaría con saldo negativo y no se podría cerrar).
 */
export async function voidItem(ctx: TenantCtx, orderId: string, itemId: string, reason: string, opts: VoidItemOptions = {}) {
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  const { items, pays } = await loadOrderParts(ctx, orderId)
  const item = items.find((i) => i.id === itemId)
  if (!item) throw notFound('Ítem')
  if (item.status === 'void' || item.status === 'rejected_sold_out') throw conflict('item_already_void', 'El ítem ya está anulado')
  if (item.status === 'picked_up' && opts.role && !VOID_APPROVER_ROLES.includes(opts.role) && !opts.approvedBy) {
    throw new DomainError(403, 'void_requires_approval', 'Anular un plato ya servido requiere el PIN de caja o de admin', { approverRoles: VOID_APPROVER_ROLES })
  }
  const [alloc] = await ctx.tx.select().from(paymentAllocations).where(eq(paymentAllocations.orderItemId, itemId)).limit(1)
  if (alloc) throw conflict('item_paid', 'El ítem ya tiene pagos asignados')
  if (BILLABLE.includes(item.status)) {
    const totals = computeTotals(items, pays)
    const totalAfter = totals.total - item.lineTotal
    if (totalAfter < totals.paid) {
      throw conflict('void_below_paid', 'La cuenta ya tiene abonos por más de lo que quedaría', { paid: totals.paid, totalAfter })
    }
  }

  await ctx.tx
    .update(orderItems)
    .set({ status: 'void', voidedAt: new Date(), voidedBy: ctx.actorId, voidReason: reason })
    .where(eq(orderItems.id, itemId))
  await releasePortions(ctx, [item])
  await bumpVersion(ctx, orderId)
  const wasInKitchen = item.status !== 'draft'
  ctx.emit({
    type: 'item.voided',
    orderId,
    channels: [CH.waiter, CH.cashier, ...(wasInKitchen ? [CH.kitchen(item.stationId)] : []), CH.dashboard],
    payload: { orderId, itemIds: [itemId], stationIds: [item.stationId], previousStatus: item.status, approvedBy: opts.approvedBy ?? null, ...otherOwner(ctx, order) }
  })
  return getOrderView(ctx, orderId)
}

function checkComp(input: CompInput) {
  const note = input.note?.trim() || null
  if (input.reason === 'otro' && (note?.length ?? 0) < 3) {
    throw badRequest('comp_note_required', 'Escribe el motivo de la cortesía (mínimo 3 caracteres)')
  }
  return { reason: input.reason, note }
}

/**
 * Marca una línea como cortesía: se sigue preparando (no sale de barra ni de cocina) pero
 * se cobra $0 y no suma INC. Queda quién la dio, cuándo, el motivo y el valor de carta.
 * - Lo ya pagado por ítem no se regala (el pago quedaría huérfano).
 * - Con abonos, el total no puede quedar por debajo de lo pagado (igual que al anular).
 */
// Decisión (H-5): la cortesía NO pide PIN aunque el plato ya esté servido, a diferencia de anular (voidItem).
// Anular lo servido es el fraude clásico (cobrar efectivo y borrar el plato); la cortesía deja el plato en la
// cuenta a $0 con motivo, quién y valor de carta, y el panel de cortesías la muestra al admin. Se prefiere que la
// mesera pueda atender un reclamo en el momento sin llamar a caja. Si algún bar necesita control, sería un ajuste.
export async function compItem(ctx: TenantCtx, orderId: string, itemId: string, input: CompInput) {
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  const comp = checkComp(input)
  const { items, pays } = await loadOrderParts(ctx, orderId)
  const item = items.find((i) => i.id === itemId)
  if (!item) throw notFound('Ítem')
  if (!COMPABLE.includes(item.status)) throw conflict('item_not_compable', 'Una línea anulada o agotada no puede ser cortesía', { status: item.status })
  if (item.compReason) throw conflict('item_already_comp', 'La línea ya es cortesía')
  const [alloc] = await ctx.tx.select().from(paymentAllocations).where(eq(paymentAllocations.orderItemId, itemId)).limit(1)
  if (alloc) throw conflict('item_paid', 'El ítem ya tiene pagos asignados')
  if (BILLABLE.includes(item.status)) {
    const totals = computeTotals(items, pays)
    const totalAfter = totals.total - item.lineTotal
    if (totalAfter < totals.paid) {
      throw conflict('comp_below_paid', 'La cuenta ya tiene abonos por más de lo que quedaría', { paid: totals.paid, totalAfter })
    }
  }
  await ctx.tx
    .update(orderItems)
    .set({ lineTotal: 0, taxAmount: 0, compReason: comp.reason, compNote: comp.note, compBy: ctx.actorId, compAt: new Date(), compValue: item.lineTotal })
    .where(eq(orderItems.id, itemId))
  await bumpVersion(ctx, orderId)
  ctx.emit({
    type: 'item.comped',
    orderId,
    channels: [CH.waiter, CH.cashier, CH.dashboard],
    payload: { orderId, itemIds: [itemId], reason: comp.reason, ...otherOwner(ctx, order) }
  })
  return getOrderView(ctx, orderId)
}

/** Quita la cortesía: la línea vuelve a su precio de carta (snapshot de precio y modificadores) */
export async function uncompItem(ctx: TenantCtx, orderId: string, itemId: string) {
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  const [item] = await ctx.tx.select().from(orderItems).where(and(eq(orderItems.orderId, orderId), eq(orderItems.id, itemId)))
  if (!item) throw notFound('Ítem')
  if (!item.compReason) throw conflict('item_not_comp', 'La línea no es cortesía')
  if (!COMPABLE.includes(item.status)) throw conflict('item_not_compable', 'La línea ya no está en la cuenta', { status: item.status })
  const deltas = (await ctx.tx.select({ d: orderItemModifiers.priceDeltaSnapshot }).from(orderItemModifiers).where(eq(orderItemModifiers.orderItemId, itemId))).map((m) => m.d)
  const amounts = lineAmounts(item.unitPriceSnapshot, deltas, item.qty, item.taxCodeSnapshot)
  await ctx.tx
    .update(orderItems)
    .set({ lineTotal: amounts.lineTotal, taxAmount: amounts.taxAmount, compReason: null, compNote: null, compBy: null, compAt: null, compValue: null })
    .where(eq(orderItems.id, itemId))
  await bumpVersion(ctx, orderId)
  // Sube lo que se cobra: la pre-cuenta que el cliente vio ya no vale
  const billReopened = BILLABLE.includes(item.status) ? await reopenBillIfRequested(ctx, order, 'uncomp') : false
  ctx.emit({ type: 'item.uncomped', orderId, channels: [CH.waiter, CH.cashier, CH.dashboard], payload: { orderId, itemIds: [itemId], ...otherOwner(ctx, order) } })
  return { billReopened, order: await getOrderView(ctx, orderId) }
}

/** Estado interno del ítem dicho en español, como predicado («ese plato … está enviado a cocina») */
const ITEM_STATE_ES: Record<string, string> = {
  draft: 'aún no se envía',
  sent: 'está enviado a cocina',
  picked_up: 'ya fue recogido',
  void: 'está anulado',
  rejected_sold_out: 'se agotó'
}
const itemStateEs = (status: string) => ITEM_STATE_ES[status] ?? 'está en otro estado'

/**
 * La mesera recoge en el pase (cocina no toca nada): sent → picked_up.
 * Sin `itemIds` recoge todo lo enviado y no retenido de la orden.
 */
export async function pickupItems(ctx: TenantCtx, orderId: string, itemIds?: string[]) {
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  // Lista vacía no significa «todo»: solo `undefined` recoge todo lo enviado
  if (itemIds && itemIds.length === 0) throw badRequest('no_items', 'Indica al menos un ítem para recoger')
  if (itemIds) {
    const rows = await ctx.tx.select().from(orderItems).where(and(eq(orderItems.orderId, orderId), inArray(orderItems.id, itemIds)))
    if (rows.length !== new Set(itemIds).size) throw notFound('Ítem')
    for (const r of rows) {
      if (r.status !== 'sent') throw conflict('invalid_transition', `Ese plato no se puede recoger: ${itemStateEs(r.status)}`, { itemId: r.id, from: r.status })
      if (r.held) throw conflict('item_held', 'El ítem es de un curso retenido; dispáralo primero', { itemId: r.id })
    }
  }
  const conds = [eq(orderItems.orderId, orderId), eq(orderItems.status, 'sent'), eq(orderItems.held, false)]
  if (itemIds) conds.push(inArray(orderItems.id, itemIds))
  const picked = await ctx.tx.update(orderItems).set({ status: 'picked_up', pickedUpAt: new Date() }).where(and(...conds)).returning()
  if (picked.length) {
    await bumpVersion(ctx, orderId)
    emitPickedUp(ctx, orderId, picked)
  }
  return { orderId, itemIds: picked.map((i) => i.id), order: await getOrderView(ctx, orderId) }
}

/**
 * Deshace un recogido (picked_up → sent): el plato vuelve a su ticket con su hora
 * original. Es el «Deshacer» de la mesera tras un toque equivocado.
 */
export async function unpickupItems(ctx: TenantCtx, orderId: string, itemIds: string[]) {
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  const rows = await ctx.tx.select().from(orderItems).where(and(eq(orderItems.orderId, orderId), inArray(orderItems.id, itemIds)))
  if (rows.length !== new Set(itemIds).size) throw notFound('Ítem')
  for (const r of rows) {
    if (r.status !== 'picked_up') throw conflict('invalid_transition', `No se puede deshacer: ese plato ${itemStateEs(r.status)}`, { itemId: r.id, from: r.status })
  }
  const restored = await ctx.tx
    .update(orderItems)
    .set({ status: 'sent', pickedUpAt: null })
    .where(and(eq(orderItems.orderId, orderId), eq(orderItems.status, 'picked_up'), inArray(orderItems.id, itemIds)))
    .returning()
  if (restored.length) {
    await bumpVersion(ctx, orderId)
    const stationIds = [...new Set(restored.map((i) => i.stationId))]
    ctx.emit({
      type: 'item.unpicked',
      orderId,
      channels: [CH.waiter, CH.cashier, CH.dashboard, ...stationIds.map(CH.kitchen)],
      payload: { orderId, itemIds: restored.map((i) => i.id), stationIds }
    })
  }
  return { orderId, itemIds: restored.map((i) => i.id), order: await getOrderView(ctx, orderId) }
}

export function emitPickedUp(ctx: TenantCtx, orderId: string, items: ItemRow[], batchId?: string) {
  const stationIds = [...new Set(items.map((i) => i.stationId))]
  ctx.emit({
    type: 'item.picked_up',
    orderId,
    channels: [CH.waiter, CH.dashboard, ...stationIds.map(CH.kitchen)],
    payload: { orderId, itemIds: items.map((i) => i.id), stationIds, ...(batchId ? { batchId } : {}) }
  })
}

/** Nota general y comensales de la orden */
export async function updateOrder(ctx: TenantCtx, orderId: string, input: { note?: string | null; guests?: number | null }) {
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  const patch: Partial<typeof orders.$inferInsert> = {}
  if (input.note !== undefined) patch.note = input.note?.trim() || null
  if (input.guests !== undefined) patch.guests = input.guests
  await ctx.tx.update(orders).set({ ...patch, version: sql`${orders.version} + 1` }).where(eq(orders.id, orderId))
  ctx.emit({
    type: 'order.updated',
    orderId,
    channels: [CH.waiter, CH.cashier, 'kitchen'],
    payload: { orderId, fields: Object.keys(patch) }
  })
  return getOrderView(ctx, orderId)
}

export async function requestBill(ctx: TenantCtx, orderId: string) {
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  // Idempotente: conserva la hora de la primera petición (mide la espera del cliente)
  if (order.billRequestedAt) return getOrderView(ctx, orderId)
  const { items } = await loadOrderParts(ctx, orderId)
  if (!items.some((i) => BILLABLE.includes(i.status))) {
    throw conflict('nothing_to_bill', 'La orden no tiene platos enviados para pedir la cuenta')
  }
  await ctx.tx.update(orders).set({ billRequestedAt: new Date(), version: sql`${orders.version} + 1` }).where(eq(orders.id, orderId))
  ctx.emit({
    type: 'order.bill_requested',
    orderId,
    channels: [CH.waiter, CH.cashier],
    payload: { orderId, tableId: order.tableId }
  })
  return getOrderView(ctx, orderId)
}

/** Pone la orden en `closed` y libera las mesas unidas a su mesa. Lo comparten el cobro y el cierre a mano */
export async function markOrderClosed(ctx: TenantCtx, order: OrderRow) {
  await ctx.tx.update(orders).set({ status: 'closed', closedAt: new Date() }).where(eq(orders.id, order.id))
  if (order.tableId) {
    await ctx.tx.update(diningTables).set({ parentTableId: null }).where(eq(diningTables.parentTableId, order.tableId))
  }
}

/**
 * Cierre a mano de la mesera cuando el tenant no usa caja: no hay cobro ni documento fiscal.
 * Exige que no queden borradores sin enviar y que la orden no tenga pagos.
 */
export async function closeOrderManually(ctx: TenantCtx, orderId: string) {
  if ((await loadSettings(ctx)).modules.cashier) {
    throw conflict('cashier_enabled', 'Con caja activa la cuenta se cierra cobrando en Caja')
  }
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  const { items } = await loadOrderParts(ctx, orderId)
  if (items.some((i) => i.status === 'draft')) {
    throw conflict('order_has_drafts', 'La orden tiene ítems sin enviar: envíalos o anúlalos antes de cerrar')
  }
  const [pay] = await ctx.tx.select().from(payments).where(and(eq(payments.orderId, orderId), isNull(payments.voidedAt))).limit(1)
  if (pay) throw conflict('order_has_payments', 'La orden tiene pagos; no se puede cerrar a mano')
  await markOrderClosed(ctx, order)
  ctx.emit({
    type: 'order.closed',
    orderId,
    channels: [CH.waiter, CH.dashboard, 'kitchen'],
    payload: { orderId, tableId: order.tableId, fiscalDocumentId: null }
  })
  return { closed: true }
}

/** Anula una orden completa (sin pagos) con motivo; los ítems vivos quedan anulados */
export async function voidOrder(ctx: TenantCtx, orderId: string, reason: string) {
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  const [pay] = await ctx.tx.select().from(payments).where(and(eq(payments.orderId, orderId), isNull(payments.voidedAt))).limit(1)
  if (pay) throw conflict('order_has_payments', 'La orden tiene pagos; no se puede anular')
  const now = new Date()
  const live = and(eq(orderItems.orderId, orderId), inArray(orderItems.status, ['draft', 'sent', 'picked_up']))
  const voided = await ctx.tx.select().from(orderItems).where(live)
  await ctx.tx.update(orderItems).set({ status: 'void', voidedAt: now, voidedBy: ctx.actorId, voidReason: reason }).where(live)
  await releasePortions(ctx, voided)
  await ctx.tx
    .update(orders)
    .set({ status: 'void', voidedAt: now, voidedBy: ctx.actorId, voidReason: reason, closedAt: now, version: sql`${orders.version} + 1` })
    .where(eq(orders.id, orderId))
  if (order.tableId) await ctx.tx.update(diningTables).set({ parentTableId: null }).where(eq(diningTables.parentTableId, order.tableId))
  const stationIds = [...new Set(voided.filter((i) => i.status !== 'draft').map((i) => i.stationId))]
  ctx.emit({
    type: 'order.voided',
    orderId,
    channels: [CH.waiter, CH.cashier, CH.dashboard, ...stationIds.map(CH.kitchen)],
    payload: { orderId, tableId: order.tableId, itemIds: voided.map((i) => i.id), stationIds }
  })
  return getOrderView(ctx, orderId)
}
