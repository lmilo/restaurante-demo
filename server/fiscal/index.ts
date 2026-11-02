import { and, eq, inArray, isNull } from 'drizzle-orm'
import { counters, diningTables, fiscalDocuments, orderItems, orders, payments, products } from '../db/schema'
import { nextCounter, type TenantCtx } from '../db/tenant'
import { DomainError, notFound } from '../domain/errors'
import { loadTenant } from '../domain/menu'
import { localDateKey } from '../domain/time'
import { BILLABLE } from '../domain/orders'
import { COMP_REASON_LABEL, type CompReason } from '../../shared/types'
import type { FiscalProvider } from './provider'
import { SimulatedProvider } from './simulated'

const providers: Record<string, FiscalProvider> = { simulated: new SimulatedProvider() }

export function providerFor(name: string): FiscalProvider {
  const p = providers[name]
  if (!p) throw new DomainError(500, 'fiscal_provider_unknown', `Proveedor fiscal desconocido: ${name}`)
  return p
}

/**
 * ¿Se puede emitir hoy? Resolución vigente en la fecha local del tenant y rango sin
 * agotar. Caja lo comprueba ANTES de registrar el pago que cierra la orden: un
 * rechazo aquí no deja un cobro hecho en el datáfono sin documento.
 */
export async function assertFiscalReady(ctx: TenantCtx, at = new Date()) {
  const tenant = await loadTenant(ctx)
  providerFor(tenant.fiscalProvider)
  const cfg = tenant.fiscalConfig
  const today = localDateKey(at, tenant.settings.timezone)
  if (cfg.validFrom && today < cfg.validFrom) {
    throw new DomainError(409, 'fiscal_resolution_not_valid_yet', 'La resolución de numeración aún no está vigente', { validFrom: cfg.validFrom })
  }
  if (cfg.validTo && today > cfg.validTo) {
    throw new DomainError(409, 'fiscal_resolution_expired', 'La resolución de numeración venció: actualízala en ajustes', { validTo: cfg.validTo })
  }
  const [c] = await ctx.tx.select({ value: counters.value }).from(counters).where(eq(counters.name, 'fiscal_pos'))
  if (cfg.rangeFrom + (c?.value ?? 0) > cfg.rangeTo) {
    throw new DomainError(409, 'fiscal_range_exhausted', 'Se agotó el rango de numeración autorizado')
  }
  return tenant
}

/**
 * Emite el documento POS de una orden pagada. Idempotente: si ya existe, lo devuelve.
 *
 * Corre dentro de la transacción del cobro porque el proveedor simulado es local y
 * síncrono. Un proveedor remoto (Alegra, DIAN directo) no debe llamarse aquí: va
 * con outbox (insertar `pending`, emitir fuera de la transacción con reintentos por
 * `number`). Ver docs/API.md §fiscal.
 */
export async function issueForOrder(ctx: TenantCtx, orderId: string) {
  const [existing] = await ctx.tx
    .select()
    .from(fiscalDocuments)
    .where(and(eq(fiscalDocuments.orderId, orderId), eq(fiscalDocuments.type, 'pos_electronico')))
  if (existing) return existing

  const issuedAt = new Date()
  const tenant = await assertFiscalReady(ctx, issuedAt)
  const [order] = await ctx.tx.select().from(orders).where(eq(orders.id, orderId))
  if (!order) throw notFound('Orden')
  const table = order.tableId ? (await ctx.tx.select().from(diningTables).where(eq(diningTables.id, order.tableId)))[0] : undefined
  const items = await ctx.tx
    .select({ item: orderItems, sku: products.sku })
    .from(orderItems)
    .innerJoin(products, and(eq(products.id, orderItems.productId), eq(products.tenantId, orderItems.tenantId)))
    .where(and(eq(orderItems.orderId, orderId), inArray(orderItems.status, BILLABLE)))
  const pays = await ctx.tx.select().from(payments).where(and(eq(payments.orderId, orderId), isNull(payments.voidedAt)))

  const cfg = tenant.fiscalConfig
  const consecutive = cfg.rangeFrom + (await nextCounter(ctx.tx, ctx.tenantId, 'fiscal_pos')) - 1
  if (consecutive > cfg.rangeTo) throw new DomainError(409, 'fiscal_range_exhausted', 'Se agotó el rango de numeración autorizado')
  const number = `${cfg.prefix}${consecutive}`
  // Aviso único al cruzar el 80 % del rango: hay que pedir una resolución nueva a tiempo
  const warnAt = cfg.rangeFrom + Math.floor((cfg.rangeTo - cfg.rangeFrom) * 0.8)
  if (consecutive === warnAt) {
    ctx.emit({ type: 'fiscal.range_low', channels: ['dashboard', 'cashier'], payload: { consecutive, rangeTo: cfg.rangeTo } })
  }

  const result = await providerFor(tenant.fiscalProvider).issue({
    number,
    consecutive,
    issuedAt,
    timezone: tenant.settings.timezone,
    seller: { name: tenant.name, nit: tenant.nit, taxRegime: tenant.taxRegime },
    config: cfg,
    order: { id: order.id, number: order.number, channel: order.channel, tableLabel: table?.label ?? null, tabName: order.tabName },
    lines: items.map(({ item, sku }) => ({
      code: sku ?? item.productId.slice(0, 8),
      description: item.compReason ? `${item.nameSnapshot} (cortesía)` : item.nameSnapshot,
      qty: item.qty,
      unitPrice: Math.round(item.lineTotal / item.qty),
      total: item.lineTotal,
      taxCode: item.taxCodeSnapshot,
      taxRateBps: item.taxRateBps,
      taxAmount: item.taxAmount,
      courtesy: item.compReason
        ? { reason: COMP_REASON_LABEL[item.compReason as CompReason] ?? item.compReason, listValue: item.compValue ?? 0 }
        : null
    })),
    payments: pays.map((p) => ({ method: p.method, amount: p.amount, tipAmount: p.tipAmount, reference: p.reference }))
  })

  const [doc] = await ctx.tx
    .insert(fiscalDocuments)
    .values({
      tenantId: ctx.tenantId,
      orderId,
      type: result.type,
      provider: result.provider,
      providerDocId: result.providerDocId,
      number,
      cudeCufe: result.cude,
      qrUrl: result.qrUrl,
      status: result.status,
      payload: result.payload,
      issuedAt
    })
    .returning()
  return doc!
}

export function fiscalView(doc: typeof fiscalDocuments.$inferSelect) {
  return {
    id: doc.id,
    orderId: doc.orderId,
    type: doc.type,
    provider: doc.provider,
    number: doc.number,
    cude: doc.cudeCufe,
    qrUrl: doc.qrUrl,
    status: doc.status,
    issuedAt: doc.issuedAt.toISOString(),
    document: doc.payload
  }
}

export async function getFiscalDocument(ctx: TenantCtx, id: string) {
  const [doc] = await ctx.tx.select().from(fiscalDocuments).where(eq(fiscalDocuments.id, id))
  if (!doc) throw notFound('Documento fiscal')
  return fiscalView(doc)
}

export async function getFiscalForOrder(ctx: TenantCtx, orderId: string) {
  const [doc] = await ctx.tx.select().from(fiscalDocuments).where(eq(fiscalDocuments.orderId, orderId))
  if (!doc) throw notFound('Documento fiscal')
  return fiscalView(doc)
}
