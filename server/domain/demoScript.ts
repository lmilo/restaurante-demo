import { and, desc, eq, isNotNull } from 'drizzle-orm'
import { diningTables, orders } from '../db/schema'
import type { TenantCtx } from '../db/tenant'
import { getFiscalForOrder } from '../fiscal'
import { chargeOrder, findOpenSession, getBill, openSession } from './cashier'
import { badRequest } from './errors'
import { getMenu, loadSettings, markSoldOut } from './menu'
import { addItems, closeOrderManually, createOrder, getOrderView, pickupItems, requestBill, sendOrder } from './orders'
import { placeOrder } from './qrOrders'

/**
 * Guion del modo presentación (/demo). Cada paso que tiene acción la ejecuta
 * con el usuario del rol que la haría en la vida real (mesera o caja), para que
 * la demo pueda correr sola («Automático») o el presentador pida «Hacerlo por mí».
 * Los pasos sin acción solo invitan a mirar un marco.
 *
 * Todo es idempotente: repetir un paso ya hecho no duplica nada. Los pasos que dependen de un módulo
 * (`cuenta`, `cobro` y `documento` de la caja; `cierre` de su ausencia; `pedido-qr` del pedido por QR)
 * se saltan si el módulo no aplica: /demo arma el guion según los módulos del bar.
 */

export const SCRIPT_TABLE = '4'
export const SCRIPT_PRODUCT_SOLD_OUT = 'Mojito tropical'
/** Promo de los martes en Comal Azul: por una margarita, una Laguna azul gratis */
export const SCRIPT_COMP_PRODUCT = 'Laguna azul'
/** Lo que pide el cliente desde el QR de la mesa del guion: una bebida de barra y algo de la cocina */
export const SCRIPT_QR_PRODUCTS = [{ name: 'Limonada natural', qty: 2 }, { name: 'Nachos', qty: 1 }] as const

export const SCRIPT_STEPS = [
  { key: 'pedido', actor: 'mesero' },
  { key: 'barra', actor: null },
  { key: 'cortesia', actor: 'mesero' },
  { key: 'agotado', actor: 'mesero' },
  { key: 'qr', actor: null },
  { key: 'pedido-qr', actor: 'qr' },
  { key: 'recoger-parcial', actor: 'mesero' },
  { key: 'recoger-todo', actor: 'mesero' },
  { key: 'cuenta', actor: 'mesero' },
  { key: 'cobro', actor: 'cajero' },
  { key: 'documento', actor: null },
  { key: 'cierre', actor: 'mesero' },
  { key: 'dashboard', actor: null }
] as const

export type ScriptStepKey = (typeof SCRIPT_STEPS)[number]['key']

async function scriptTable(ctx: TenantCtx) {
  const [t] = await ctx.tx.select().from(diningTables).where(and(eq(diningTables.label, SCRIPT_TABLE), eq(diningTables.active, true)))
  if (!t) throw badRequest('demo_table_missing', `No existe la mesa ${SCRIPT_TABLE}`)
  return t
}

/** La orden del guion: la abierta de la mesa o, si ya se cobró, la última cerrada de hoy */
async function scriptOrder(ctx: TenantCtx) {
  const table = await scriptTable(ctx)
  const [open] = await ctx.tx.select().from(orders).where(and(eq(orders.tableId, table.id), eq(orders.status, 'open')))
  if (open) return open
  const [closed] = await ctx.tx
    .select()
    .from(orders)
    .where(and(eq(orders.tableId, table.id), eq(orders.status, 'closed'), isNotNull(orders.closedAt)))
    .orderBy(desc(orders.closedAt))
    .limit(1)
  return closed && Date.now() - closed.closedAt!.getTime() < 6 * 3600_000 ? closed : null
}

async function requireOrder(ctx: TenantCtx) {
  const o = await scriptOrder(ctx)
  if (!o) throw badRequest('demo_step_order', `Primero haz el paso 1: la mesera abre la mesa ${SCRIPT_TABLE} y pide`)
  return o
}

/** Ids de carta por nombre: el guion no depende de UUID sembrados */
async function catalog(ctx: TenantCtx) {
  const menu = await getMenu(ctx, { publicView: false })
  const products = menu.categories.flatMap((c) => c.products)
  const product = (name: string) => {
    const p = products.find((x) => x.name === name)
    if (!p) throw badRequest('demo_product_missing', `No está en la carta: ${name}`)
    return p
  }
  const mod = (p: (typeof products)[number], group: string, option: string) => {
    const g = p.modifierGroups.find((x) => x.name === group)
    const m = g?.modifiers.find((x) => x.name === option) ?? g?.modifiers[0]
    if (!m) throw badRequest('demo_modifier_missing', `${p.name}: falta ${group}`)
    return m.id
  }
  const note = (p: (typeof products)[number], text: string) => {
    const quickNotes: { id: string; text: string }[] = 'quickNotes' in p ? p.quickNotes : []
    return quickNotes.filter((n) => n.text === text).map((n) => n.id)
  }
  return { product, mod, note }
}

export async function runScriptStep(ctx: TenantCtx, key: ScriptStepKey) {
  const modules = (await loadSettings(ctx)).modules
  const notApplicable =
    (['cuenta', 'cobro', 'documento'].includes(key) && !modules.cashier) ||
    (key === 'cierre' && modules.cashier) ||
    (key === 'pedido-qr' && !modules.qrOrdering)
  if (notApplicable) return { orderId: null, skipped: true }
  switch (key) {
    case 'pedido': {
      const table = await scriptTable(ctx)
      let order = await scriptOrder(ctx)
      if (order?.status === 'closed') order = null
      if (!order) {
        const v = await createOrder(ctx, { channel: 'mesa', tableId: table.id, guests: 3, note: 'Llegan para el partido' })
        order = (await ctx.tx.select().from(orders).where(eq(orders.id, v.id)))[0]!
      }
      const view = await getOrderView(ctx, order.id)
      if (view.items.some((i) => i.status !== 'void' && i.status !== 'rejected_sold_out')) return { orderId: order.id, skipped: true }
      const c = await catalog(ctx)
      const comal = c.product('Comal Azul')
      const margarita = c.product('Margarita')
      const bud = c.product('Budweiser')
      const empanadas = c.product('Empanaditas')
      await addItems(ctx, order.id, [
        { productId: comal.id, qty: 2, seat: 1, quickNoteIds: c.note(comal, 'Poco dulce') },
        { productId: margarita.id, qty: 1, seat: 2, modifierIds: [c.mod(margarita, 'Escarchado', 'Sal')] },
        { productId: bud.id, qty: 2, seat: 3, modifierIds: [c.mod(bud, 'Cerveza', 'Michelada')] },
        { productId: empanadas.id, qty: 1, seat: null, quickNoteIds: c.note(empanadas, 'Ají aparte'), allergyNote: 'Maní' }
      ])
      const sent = await sendOrder(ctx, order.id)
      return { orderId: order.id, batchId: sent.batchId }
    }
    case 'cortesia': {
      const order = await requireOrder(ctx)
      if (order.status !== 'open') return { orderId: order.id, skipped: true }
      const view = await getOrderView(ctx, order.id)
      if (view.items.some((i) => i.comp && i.status !== 'void')) return { orderId: order.id, skipped: true }
      // La promo entra como cualquier línea: va a la barra y se prepara, pero se cobra $0
      const laguna = (await catalog(ctx)).product(SCRIPT_COMP_PRODUCT)
      const sent = await sendOrder(ctx, order.id, {
        itemIds: (await addItems(ctx, order.id, [{ productId: laguna.id, qty: 1, seat: 2, comp: { reason: 'promo', note: 'Martes: margarita + Laguna azul' } }])).itemIds
      })
      return { orderId: order.id, batchId: sent.batchId }
    }
    case 'agotado': {
      const c = await catalog(ctx)
      const p = c.product(SCRIPT_PRODUCT_SOLD_OUT)
      if (!p.available) return { productId: p.id, skipped: true }
      await markSoldOut(ctx, p.id)
      return { productId: p.id }
    }
    case 'pedido-qr': {
      const table = await scriptTable(ctx)
      const order = await scriptOrder(ctx)
      if (order?.status === 'open') {
        const view = await getOrderView(ctx, order.id)
        if (view.items.some((i) => i.name === SCRIPT_QR_PRODUCTS[0].name && i.status !== 'void')) return { orderId: order.id, skipped: true }
      }
      const c = await catalog(ctx)
      const r = await placeOrder(ctx, table.id, SCRIPT_QR_PRODUCTS.map((p) => ({ productId: c.product(p.name).id, qty: p.qty, modifierIds: [], note: null })))
      return { orderId: order?.id ?? null, sent: r.sent.length }
    }
    case 'cierre': {
      const order = await requireOrder(ctx)
      if (order.status !== 'open') return { orderId: order.id, skipped: true }
      await closeOrderManually(ctx, order.id)
      return { orderId: order.id }
    }
    case 'recoger-parcial': {
      const order = await requireOrder(ctx)
      const view = await getOrderView(ctx, order.id)
      // Los dos Comal Azul salen primero: el ticket de la barra se encoge
      const first = view.items.find((i) => i.status === 'sent' && !i.held && i.name === 'Comal Azul')
      if (!first) return { orderId: order.id, skipped: true }
      const r = await pickupItems(ctx, order.id, [first.id])
      return { orderId: order.id, itemIds: r.itemIds }
    }
    case 'recoger-todo': {
      const order = await requireOrder(ctx)
      if (order.status !== 'open') return { orderId: order.id, skipped: true }
      const r = await pickupItems(ctx, order.id)
      return { orderId: order.id, itemIds: r.itemIds }
    }
    case 'cuenta': {
      const order = await requireOrder(ctx)
      if (order.status !== 'open' || order.billRequestedAt) return { orderId: order.id, skipped: true }
      await requestBill(ctx, order.id)
      return { orderId: order.id }
    }
    case 'cobro': {
      const order = await requireOrder(ctx)
      if (order.status === 'closed') return { orderId: order.id, skipped: true, ...(await documentOf(ctx, order.id)) }
      if (!(await findOpenSession(ctx))) await openSession(ctx, 200_000)
      // Dividida en dos partes iguales: una en efectivo con propina del 10 %, otra por Nequi.
      // La Laguna azul de cortesía no suma: el saldo ya viene sin ella
      const bill = await getBill(ctx, order.id)
      const balance = bill.order.totals.balance
      const half = Math.ceil(balance / 2)
      const tip = (bill.tips.enabled ? bill.tips.suggestedAmount : 0) ?? 0
      const received = Math.ceil((half + tip) / 10_000) * 10_000
      await chargeOrder(ctx, order.id, { split: { kind: 'equal', parts: 2 }, tenders: [{ method: 'efectivo', amount: half, tip, received }] })
      const rest = (await getBill(ctx, order.id)).order.totals.balance
      const r = await chargeOrder(ctx, order.id, { split: { kind: 'equal', parts: 2 }, tenders: [{ method: 'nequi', amount: rest, reference: 'NQ-4821' }] })
      return { orderId: order.id, fiscalDocumentId: r.fiscalDocument?.id ?? null }
    }
    case 'documento': {
      const order = await requireOrder(ctx)
      return { orderId: order.id, ...(await documentOf(ctx, order.id)) }
    }
    default: {
      const order = await scriptOrder(ctx)
      return { orderId: order?.id ?? null, skipped: true }
    }
  }
}

async function documentOf(ctx: TenantCtx, orderId: string) {
  const view = await getOrderView(ctx, orderId)
  if (view.status !== 'closed') return { fiscalDocumentId: null }
  const doc = await getFiscalForOrder(ctx, orderId)
  return { fiscalDocumentId: doc.id, fiscalNumber: doc.number }
}
