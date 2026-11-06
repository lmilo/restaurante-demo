import { and, asc, desc, eq, isNull, ne, sql } from 'drizzle-orm'
import type { PaymentMethod } from '../../shared/types'
import { PAYMENT_METHODS } from '../../shared/types'
import { cashMovements, cashSessions, diningTables, orders, paymentAllocations, payments } from '../db/schema'
import { uuidv7, type TenantCtx } from '../db/tenant'
import { assertFiscalReady, fiscalView, issueForOrder } from '../fiscal'
import { CH } from './channels'
import { badRequest, conflict, notFound } from './errors'
import { loadSettings, tipsActive } from './menu'
import { suggestedTip, TIP_SUGGESTED_BPS } from './money'
import { assertOpen, BILLABLE, markOrderClosed, computeTotals, defaultLocationId, getOrderView, loadOrderParts, lockOrder } from './orders'

// ---------------------------------------------------------------- turno de caja

export async function findOpenSession(ctx: TenantCtx) {
  const [s] = await ctx.tx.select().from(cashSessions).where(isNull(cashSessions.closedAt)).limit(1)
  return s ?? null
}

export async function sessionSummary(ctx: TenantCtx, sessionId: string) {
  const [s] = await ctx.tx.select().from(cashSessions).where(eq(cashSessions.id, sessionId))
  if (!s) throw notFound('Turno de caja')
  const pays = await ctx.tx.select().from(payments).where(and(eq(payments.cashSessionId, sessionId), isNull(payments.voidedAt)))
  const moves = await ctx.tx.select().from(cashMovements).where(eq(cashMovements.cashSessionId, sessionId)).orderBy(asc(cashMovements.createdAt))

  const byMethod = Object.fromEntries(
    PAYMENT_METHODS.map((m) => {
      const ps = pays.filter((p) => p.method === m)
      return [m, { count: ps.length, amount: ps.reduce((a, p) => a + p.amount, 0), tips: ps.reduce((a, p) => a + p.tipAmount, 0) }]
    })
  ) as Record<PaymentMethod, { count: number; amount: number; tips: number }>
  const cashIn = moves.filter((m) => m.type === 'in').reduce((a, m) => a + m.amount, 0)
  const cashOut = moves.filter((m) => m.type === 'out').reduce((a, m) => a + m.amount, 0)
  // Arqueo: esperado = base + efectivo cobrado (incluye propinas en efectivo) + entradas − salidas
  const expectedCash = s.openingFloat + byMethod.efectivo.amount + byMethod.efectivo.tips + cashIn - cashOut

  return {
    id: s.id,
    openedBy: s.openedBy,
    openedAt: s.openedAt.toISOString(),
    closedBy: s.closedBy,
    closedAt: s.closedAt?.toISOString() ?? null,
    openingFloat: s.openingFloat,
    cashSales: byMethod.efectivo.amount,
    cashTips: byMethod.efectivo.tips,
    cashIn,
    cashOut,
    expectedCash: s.closedAt ? s.expectedCash! : expectedCash,
    countedCash: s.countedCash,
    difference: s.difference,
    notes: s.notes,
    byMethod,
    totalSales: pays.reduce((a, p) => a + p.amount, 0),
    totalTips: pays.reduce((a, p) => a + p.tipAmount, 0),
    paymentsCount: pays.length,
    movements: moves.map((m) => ({ id: m.id, type: m.type, amount: m.amount, reason: m.reason, actorId: m.actorId, createdAt: m.createdAt.toISOString() }))
  }
}

export async function currentSession(ctx: TenantCtx) {
  const s = await findOpenSession(ctx)
  return s ? sessionSummary(ctx, s.id) : null
}

export async function openSession(ctx: TenantCtx, openingFloat: number) {
  if (await findOpenSession(ctx)) throw conflict('session_already_open', 'Ya hay un turno de caja abierto')
  const [s] = await ctx.tx
    .insert(cashSessions)
    .values({ tenantId: ctx.tenantId, locationId: await defaultLocationId(ctx), openedBy: ctx.actorId!, openingFloat })
    .returning()
  ctx.emit({ type: 'cash.session_opened', channels: [CH.cashier, CH.dashboard], payload: { sessionId: s!.id } })
  return sessionSummary(ctx, s!.id)
}

/**
 * Bloquea el turno abierto en la misma consulta que lo busca: si un cierre hace
 * commit mientras esperamos el bloqueo, Postgres reevalúa `closed_at is null` sobre
 * la fila nueva y no la devuelve. Así un cobro no cae en un turno ya arqueado y
 * dos cierres concurrentes no se pisan.
 */
async function requireOpenSession(ctx: TenantCtx) {
  const [s] = await ctx.tx.select().from(cashSessions).where(isNull(cashSessions.closedAt)).limit(1).for('update')
  if (!s) throw conflict('no_open_session', 'No hay turno de caja abierto')
  return s
}

export async function addMovement(ctx: TenantCtx, input: { type: 'in' | 'out'; amount: number; reason: string }) {
  const s = await requireOpenSession(ctx)
  if (input.type === 'out') {
    // El turno está bloqueado FOR UPDATE: la comparación no se cruza con otro movimiento ni con un cobro
    const { expectedCash } = await sessionSummary(ctx, s.id)
    if (input.amount > expectedCash) {
      throw conflict('cash_out_exceeds_expected', 'La salida supera el efectivo esperado en caja', { expectedCash, amount: input.amount })
    }
  }
  await ctx.tx.insert(cashMovements).values({ tenantId: ctx.tenantId, cashSessionId: s.id, ...input, actorId: ctx.actorId! })
  ctx.emit({ type: 'cash.movement', channels: [CH.cashier, CH.dashboard], payload: { sessionId: s.id, type: input.type } })
  return sessionSummary(ctx, s.id)
}

export async function closeSession(ctx: TenantCtx, input: { countedCash: number; notes?: string | null }) {
  const s = await requireOpenSession(ctx)
  const summary = await sessionSummary(ctx, s.id)
  const difference = input.countedCash - summary.expectedCash
  if (difference !== 0 && (input.notes?.trim().length ?? 0) < 3) {
    throw badRequest('difference_note_required', 'Explica la diferencia del arqueo (mínimo 3 caracteres)', { difference })
  }
  await ctx.tx
    .update(cashSessions)
    .set({
      closedAt: new Date(),
      closedBy: ctx.actorId,
      countedCash: input.countedCash,
      expectedCash: summary.expectedCash,
      difference,
      notes: input.notes ?? null
    })
    .where(eq(cashSessions.id, s.id))
  ctx.emit({ type: 'cash.session_closed', channels: [CH.cashier, CH.dashboard], payload: { sessionId: s.id } })
  return sessionSummary(ctx, s.id)
}

export async function listSessions(ctx: TenantCtx, limit = 10) {
  const rows = await ctx.tx.select().from(cashSessions).orderBy(desc(cashSessions.openedAt)).limit(limit)
  return Promise.all(rows.map((r) => sessionSummary(ctx, r.id)))
}

// ---------------------------------------------------------------- cuenta

async function itemRemaining(ctx: TenantCtx, orderId: string) {
  const { items, allocs } = await loadOrderParts(ctx, orderId)
  const allocated = new Map<string, number>()
  for (const a of allocs) allocated.set(a.orderItemId, (allocated.get(a.orderItemId) ?? 0) + a.amount)
  return items
    .filter((i) => BILLABLE.includes(i.status))
    .map((i) => ({ id: i.id, seat: i.seat, lineTotal: i.lineTotal, remaining: i.lineTotal - (allocated.get(i.id) ?? 0) }))
}

/** Pre-cuenta: lo que caja muestra antes de cobrar (Ley 1935, art. 4: detalle antes de pagar) */
export async function getBill(ctx: TenantCtx, orderId: string) {
  const settings = await loadSettings(ctx)
  const order = await getOrderView(ctx, orderId)
  const remaining = await itemRemaining(ctx, orderId)
  const seats = new Map<string, { seat: number | null; total: number; unpaid: number }>()
  for (const r of remaining) {
    const key = String(r.seat)
    const s = seats.get(key) ?? { seat: r.seat, total: 0, unpaid: 0 }
    s.total += r.lineTotal
    s.unpaid += r.remaining
    seats.set(key, s)
  }
  const taxes = new Map<string, { taxCode: string; rateBps: number; base: number; amount: number }>()
  for (const i of order.items.filter((x) => BILLABLE.includes(x.status))) {
    const t = taxes.get(i.taxCode) ?? { taxCode: i.taxCode, rateBps: i.taxRateBps, base: 0, amount: 0 }
    t.base += i.lineTotal - i.taxAmount
    t.amount += i.taxAmount
    taxes.set(i.taxCode, t)
  }
  return {
    order,
    taxes: [...taxes.values()],
    seats: [...seats.values()].sort((a, b) => (a.seat ?? 999) - (b.seat ?? 999)),
    tips: tipsActive(settings)
      ? {
          enabled: true,
          suggestedRateBps: TIP_SUGGESTED_BPS,
          suggestedAmount: suggestedTip(order.totals.subtotal),
          maxTotal: suggestedTip(order.totals.subtotal),
          alreadyTipped: order.totals.tips,
          // Una cortesía posterior a un abono con propina puede dejar el tope por debajo de lo ya cobrado
          capExceeded: order.totals.tips > suggestedTip(order.totals.subtotal),
          legend: 'La propina es voluntaria. Puedes aceptarla, modificarla o rechazarla. Si tienes inconvenientes, comunícate con la Superintendencia de Industria y Comercio.'
        }
      : { enabled: false }
  }
}

/** Efectivo recibido a partir del cual la UI pide confirmar: más de 10 veces lo que se cobra */
export const CASH_RECEIVED_WARN_FACTOR = 10

export type ChargeWarning =
  | { code: 'reference_reused'; method: PaymentMethod; channel: string; label: string | null; orderNumber: number }
  | { code: 'cash_received_high'; received: number; due: number }

/**
 * ¿Esta referencia ya se usó en otra cuenta del turno? Solo avisa: el voucher del datáfono puede repetirse
 * entre terminales y no hay certeza de error, así que el cobro nunca se rechaza por esto.
 */
export async function referenceUsedInSession(ctx: TenantCtx, sessionId: string, method: PaymentMethod, reference: string, exceptOrderId: string) {
  const ref = reference.trim()
  if (ref.length < 4) return null
  const [row] = await ctx.tx
    .select({ number: orders.number, channel: orders.channel, tableLabel: diningTables.label, tabName: orders.tabName })
    .from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .leftJoin(diningTables, eq(diningTables.id, orders.tableId))
    .where(
      and(
        eq(payments.cashSessionId, sessionId),
        eq(payments.method, method),
        sql`lower(${payments.reference}) = lower(${ref})`,
        isNull(payments.voidedAt),
        ne(payments.orderId, exceptOrderId)
      )
    )
    .limit(1)
  return row ? { orderNumber: row.number, channel: row.channel, label: row.tableLabel ?? row.tabName } : null
}

export async function checkReference(ctx: TenantCtx, method: PaymentMethod, reference: string, orderId: string) {
  const s = await findOpenSession(ctx)
  if (!s || method === 'efectivo') return { used: false as const }
  const used = await referenceUsedInSession(ctx, s.id, method, reference, orderId)
  return used ? { used: true as const, ...used } : { used: false as const }
}

export interface TenderInput {
  method: PaymentMethod
  amount: number
  tip?: number
  received?: number | null
  reference?: string | null
}

export type SplitInput =
  | { kind: 'full' }
  | { kind: 'seat'; seat: number | null }
  | { kind: 'items'; itemIds: string[] }
  | { kind: 'equal'; parts: number }

/**
 * Cobra una parte de la cuenta con uno o varios medios de pago.
 *
 * - full: cualquier valor hasta el saldo (permite abonos).
 * - seat / items: el valor exacto de lo pendiente de esos ítems; queda
 *   registrado en payment_allocations para no cobrarlos dos veces.
 * - equal: saldo / partes restantes (la última parte absorbe el redondeo).
 *
 * Al llegar el saldo a 0 la orden se cierra y se emite el documento POS.
 */
export async function chargeOrder(ctx: TenantCtx, orderId: string, input: { split: SplitInput; tenders: TenderInput[] }) {
  const session = await requireOpenSession(ctx)
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  const settings = await loadSettings(ctx)
  const { items, pays } = await loadOrderParts(ctx, orderId)
  if (items.some((i) => i.status === 'draft')) {
    throw conflict('order_has_drafts', 'La orden tiene ítems sin enviar: envíalos o anúlalos antes de cobrar')
  }
  const totals = computeTotals(items, pays)
  if (totals.balance <= 0) throw conflict('nothing_to_charge', 'La orden no tiene saldo pendiente')
  if (input.tenders.length === 0) throw badRequest('no_tenders', 'Indica al menos un medio de pago')
  // El comprobante electrónico es lo único que permite conciliar el pago: la UI lo exige y el servidor también
  for (const t of input.tenders) {
    if (t.method !== 'efectivo' && (t.reference?.trim().length ?? 0) < 4) {
      throw badRequest('reference_required', `Falta la referencia de ${t.method} (mínimo 4 caracteres)`, { method: t.method })
    }
  }

  // Valor a cobrar y, si aplica, asignación por ítem
  let due: number
  let targets: { id: string; remaining: number }[] = []
  const split = input.split
  if (split.kind === 'seat' || split.kind === 'items') {
    const remaining = await itemRemaining(ctx, orderId)
    targets =
      split.kind === 'seat'
        ? remaining.filter((r) => r.seat === split.seat && r.remaining > 0)
        : remaining.filter((r) => split.itemIds.includes(r.id) && r.remaining > 0)
    if (split.kind === 'items' && targets.length !== new Set(split.itemIds).size) {
      throw badRequest('invalid_items', 'Algún ítem no existe, no es cobrable o ya está pagado')
    }
    if (targets.length === 0) throw conflict('nothing_to_charge', 'No hay ítems pendientes para esa división')
    due = Math.min(totals.balance, targets.reduce((a, t) => a + t.remaining, 0))
  } else if (split.kind === 'equal') {
    if (!Number.isInteger(split.parts) || split.parts < 2 || split.parts > 20) throw badRequest('invalid_parts', 'Partes entre 2 y 20')
    const kind = `equal:${split.parts}`
    const done = new Set(pays.filter((p) => p.splitKind === kind).map((p) => p.chargeId)).size
    const left = split.parts - done
    if (left <= 0) throw conflict('equal_parts_done', 'Ya se cobraron todas las partes')
    due = left === 1 ? totals.balance : Math.ceil(totals.balance / left)
  } else {
    due = totals.balance
  }

  const sum = input.tenders.reduce((a, t) => a + t.amount, 0)
  if (input.tenders.some((t) => !Number.isInteger(t.amount) || t.amount <= 0)) throw badRequest('invalid_amount', 'Montos enteros y positivos')
  if (split.kind === 'full' ? sum > due : sum !== due) {
    throw badRequest('amount_mismatch', split.kind === 'full' ? 'El pago supera el saldo' : 'La suma de los pagos no coincide con la parte a cobrar', {
      due,
      sum
    })
  }

  // Propina: voluntaria, solo si el tenant la activa, y en total no más del 10 % sugerido (Ley 1935 art. 3)
  const tipSum = input.tenders.reduce((a, t) => a + (t.tip ?? 0), 0)
  if (tipSum > 0 && !tipsActive(settings)) throw badRequest('tips_disabled', 'Este restaurante no tiene propina activa')
  if (input.tenders.some((t) => t.tip !== undefined && (!Number.isInteger(t.tip) || t.tip < 0))) throw badRequest('invalid_tip', 'Propina inválida')
  const tipCap = suggestedTip(totals.subtotal)
  // Sin propina nueva el cobro no se bloquea: la ya cobrada se respeta aunque una cortesía posterior baje el tope
  if (tipSum > 0 && totals.tips + tipSum > tipCap) {
    throw badRequest('tip_over_cap', 'La propina no puede superar el 10 % del consumo', { max: Math.max(0, tipCap - totals.tips) })
  }

  // Si este cobro cierra la orden, el documento POS debe poder emitirse antes de registrar el pago
  if (sum >= totals.balance) await assertFiscalReady(ctx)

  const chargeId = uuidv7()
  const splitKind = split.kind === 'equal' ? `equal:${split.parts}` : split.kind
  const created: (typeof payments.$inferSelect)[] = []
  const warnings: ChargeWarning[] = []
  for (const t of input.tenders) {
    if (t.method === 'efectivo') continue
    const used = await referenceUsedInSession(ctx, session.id, t.method, t.reference!, orderId)
    if (used) warnings.push({ code: 'reference_reused', method: t.method, ...used })
  }
  let totalChange = 0
  for (const t of input.tenders) {
    const tip = t.tip ?? 0
    let change = 0
    let received: number | null = null
    if (t.method === 'efectivo') {
      received = t.received ?? t.amount + tip
      if (received < t.amount + tip) throw badRequest('insufficient_cash', 'El efectivo recibido no alcanza', { needed: t.amount + tip })
      change = received - t.amount - tip
      // Aviso sin bloqueo: un billete de más es un error de digitación probable, pero puede ser real
      if (received > (due + tipSum) * CASH_RECEIVED_WARN_FACTOR) warnings.push({ code: 'cash_received_high', received, due })
    }
    totalChange += change
    const [p] = await ctx.tx
      .insert(payments)
      .values({
        tenantId: ctx.tenantId,
        orderId,
        cashSessionId: session.id,
        chargeId,
        splitKind,
        method: t.method,
        amount: t.amount,
        tipAmount: tip,
        receivedAmount: received,
        changeAmount: change,
        reference: t.reference?.trim() || null,
        createdBy: ctx.actorId!
      })
      .returning()
    created.push(p!)
  }

  // Reparte cada pago sobre los ítems objetivo, en orden
  if (targets.length) {
    const allocs: (typeof paymentAllocations.$inferInsert)[] = []
    let ti = 0
    let left = targets[0]!.remaining
    for (const p of created) {
      let toPlace = p.amount
      while (toPlace > 0 && ti < targets.length) {
        const take = Math.min(toPlace, left)
        const existing = allocs.find((a) => a.paymentId === p.id && a.orderItemId === targets[ti]!.id)
        if (existing) existing.amount += take
        else allocs.push({ tenantId: ctx.tenantId, paymentId: p.id, orderItemId: targets[ti]!.id, amount: take })
        toPlace -= take
        left -= take
        if (left === 0 && ++ti < targets.length) left = targets[ti]!.remaining
      }
    }
    if (allocs.length) await ctx.tx.insert(paymentAllocations).values(allocs)
  }

  await ctx.tx.update(orders).set({ version: sql`${orders.version} + 1` }).where(eq(orders.id, orderId))
  ctx.emit({
    type: 'payment.created',
    orderId,
    channels: [CH.cashier, CH.dashboard, CH.waiter],
    payload: { orderId, chargeId, paymentIds: created.map((p) => p.id) }
  })

  const after = computeTotals(items, [...pays, ...created])
  let fiscalDocument = null
  if (after.balance <= 0) fiscalDocument = await closePaidOrder(ctx, order)

  return {
    chargeId,
    due,
    change: totalChange,
    payments: created.map((p) => ({ id: p.id, method: p.method, amount: p.amount, tipAmount: p.tipAmount, receivedAmount: p.receivedAmount, changeAmount: p.changeAmount, reference: p.reference })),
    closed: after.balance <= 0,
    warnings,
    fiscalDocument: fiscalDocument ? { id: fiscalDocument.id, number: fiscalDocument.number, cude: fiscalDocument.cude } : null,
    bill: await getBill(ctx, orderId)
  }
}

/**
 * Cierra sin cobro nuevo una cuenta con saldo 0: todo quedó en cortesía, o los abonos ya
 * cubren lo que queda después de una cortesía. Emite el documento POS igual que un cobro.
 */
export async function closeZeroBalance(ctx: TenantCtx, orderId: string) {
  await requireOpenSession(ctx)
  const order = await lockOrder(ctx, orderId)
  assertOpen(order)
  const { items, pays } = await loadOrderParts(ctx, orderId)
  if (items.some((i) => i.status === 'draft')) {
    throw conflict('order_has_drafts', 'La orden tiene ítems sin enviar: envíalos o anúlalos antes de cerrar')
  }
  if (!items.some((i) => BILLABLE.includes(i.status))) throw conflict('nothing_to_bill', 'La orden no tiene nada para cerrar; anúlala')
  const totals = computeTotals(items, pays)
  if (totals.balance > 0) throw conflict('balance_pending', 'La cuenta todavía tiene saldo por cobrar', { balance: totals.balance })
  await assertFiscalReady(ctx)
  const doc = await closePaidOrder(ctx, order)
  return { closed: true, fiscalDocument: { id: doc.id, number: doc.number, cude: doc.cude } }
}

async function closePaidOrder(ctx: TenantCtx, order: typeof orders.$inferSelect) {
  await markOrderClosed(ctx, order)
  // Lo enviado y no recogido se deja como está: el tiempo "enviado → recogido" no se falsea.
  // La orden cerrada sale de la pantalla de cocina igual (solo muestra órdenes abiertas).
  const doc = fiscalView(await issueForOrder(ctx, order.id))
  ctx.emit({
    type: 'order.closed',
    orderId: order.id,
    channels: [CH.waiter, CH.cashier, CH.dashboard, 'kitchen'],
    payload: { orderId: order.id, tableId: order.tableId, fiscalDocumentId: doc.id }
  })
  return doc
}

/** Órdenes abiertas con saldo, para la lista de caja */
export async function listOpenOrders(ctx: TenantCtx) {
  const open = await ctx.tx.select().from(orders).where(eq(orders.status, 'open')).orderBy(asc(orders.openedAt))
  return Promise.all(open.map((o) => getOrderView(ctx, o.id))).then((views) =>
    views.map((v) => ({
      id: v.id,
      number: v.number,
      channel: v.channel,
      tableId: v.tableId,
      tableLabel: v.tableLabel,
      tabName: v.tabName,
      openedAt: v.openedAt,
      billRequestedAt: v.billRequestedAt,
      kitchenState: v.kitchenState,
      paymentState: v.paymentState,
      totals: v.totals
    }))
  )
}

