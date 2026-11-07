import { createHash } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { diningTables, orderItems, orders, users } from '../db/schema'
import { withTenant, type TenantCtx } from '../db/tenant'
import { createRateLimiter } from '../utils/rateLimit'
import { assertWritable } from './accountStatus'
import { resolveQr } from './auth'
import { CH } from './channels'
import { DomainError, conflict, notFound } from './errors'
import { withIdempotency } from './idempotency'
import { assertModule, loadSettings } from './menu'
import { addItems, createOrder, sendOrder } from './orders'

/**
 * Pedido del cliente desde el QR de su mesa. La ruta es pública (sin sesión), así que todo lo que
 * llega es hostil: el precio sale del producto, los modificadores se validan como los de la mesera,
 * y hay límites de líneas, unidades, texto y frecuencia.
 */

export const QR_ACTOR_NAME = 'Cliente (QR)'
export const QR_MAX_LINES = 20
export const QR_MAX_UNITS = 20
export const QR_NOTE_MAX = 140
/** Envíos por IP y mesa en la ventana (en memoria: por instancia) */
export const QR_RATE = { max: 3, windowMs: 5 * 60_000 } as const

export const qrOrderLimiter = createRateLimiter(QR_RATE.max, QR_RATE.windowMs)

export const qrOrderInput = z.object({
  items: z
    .array(
      z.object({
        productId: z.uuid(),
        qty: z.number().int().min(1).max(QR_MAX_UNITS),
        modifierIds: z.array(z.uuid()).max(20).default([]),
        note: z.string().trim().max(QR_NOTE_MAX).nullish()
      })
    )
    .min(1)
    .max(QR_MAX_LINES),
  idempotencyKey: z.string().min(8).max(100)
}).refine((v) => v.items.reduce((n, i) => n + i.qty, 0) <= QR_MAX_UNITS, { message: `Máximo ${QR_MAX_UNITS} unidades por pedido`, path: ['items'] })
export type QrOrderInput = z.infer<typeof qrOrderInput>

export interface QrOrderResult {
  tableLabel: string
  /** La mesa estaba libre y este pedido la abrió */
  opened: boolean
  sent: { name: string; qty: number }[]
  rejected: { name: string; qty: number; reason: string }[]
  /** Suma de lo enviado, con impuesto incluido */
  total: number
}

/** Id estable del usuario sistema de un tenant: no hace falta buscarlo por nombre ni migrar nada */
export function qrActorId(tenantId: string): string {
  const h = createHash('sha256').update(`restaurante-demo:qr-actor:${tenantId}`).digest('hex')
  const variant = ((parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`
}

/**
 * Usuario sistema «Cliente (QR)»: `openedBy` y `createdBy` son NOT NULL con FK a users. Inactivo, no sale
 * en el login y no puede entrar; el pinHash no es un hash válido, así que ningún PIN le sirve. Idempotente.
 */
export async function ensureQrActor(ctx: TenantCtx): Promise<string> {
  const id = qrActorId(ctx.tenantId)
  const [existing] = await ctx.tx.select({ id: users.id }).from(users).where(eq(users.id, id))
  if (!existing) {
    await ctx.tx.insert(users).values({ id, tenantId: ctx.tenantId, name: QR_ACTOR_NAME, role: 'mesero', pinHash: '!', active: false }).onConflictDoNothing()
  }
  return id
}

/** Nada salió (todo agotado) en una mesa que este pedido iba a abrir: se revierte para no dejarla ocupada y vacía */
class NothingSent extends Error {
  constructor(public result: QrOrderResult) {
    super('nothing_sent')
  }
}

export async function submitQrOrder(input: { token: string; ip: string; order: QrOrderInput }): Promise<QrOrderResult> {
  const qr = await resolveQr(input.token)
  if (!qr) throw notFound('Mesa')
  try {
    return await withTenant(
      qr.tenantId,
      async (ctx) => {
        await assertModule(ctx, 'qrOrdering')
        await assertWritable(ctx, { message: 'Este bar no está recibiendo pedidos por QR en este momento.' })
        await ensureQrActor(ctx)
        const { result } = await withIdempotency(ctx, `qr:${input.order.idempotencyKey}`, `qr-order:${qr.tableId}`, input.order.items, () => {
          // Dentro de la idempotencia: reintentar un pedido ya recibido (mala señal) no gasta cupo del límite
          const limit = qrOrderLimiter.hit(`${input.ip}:${qr.tableId}`)
          if (!limit.ok) {
            throw new DomainError(429, 'too_many_orders', 'Ya enviaste varios pedidos seguidos. Espera unos minutos o pídeselo a tu mesera.', {
              retryAfterSeconds: Math.ceil(limit.retryAfterMs / 1000)
            })
          }
          return placeOrder(ctx, qr.tableId, input.order.items)
        })
        return result
      },
      { actorId: qrActorId(qr.tenantId) }
    )
  } catch (err) {
    if (err instanceof NothingSent) return err.result
    throw err
  }
}

/** También lo usa el guion de /demo para que «Hacerlo por mí» pida como lo haría el cliente */
export async function placeOrder(ctx: TenantCtx, tableId: string, items: QrOrderInput['items']): Promise<QrOrderResult> {
  const [table] = await ctx.tx.select().from(diningTables).where(eq(diningTables.id, tableId)).for('update')
  if (!table || !table.active) throw notFound('Mesa')
  // Una mesa unida pide sobre la orden de la principal
  const ownerId = table.parentTableId ?? table.id
  if (ownerId !== table.id) await ctx.tx.select({ id: diningTables.id }).from(diningTables).where(eq(diningTables.id, ownerId)).for('update')

  const [open] = await ctx.tx.select({ id: orders.id }).from(orders).where(and(eq(orders.tableId, ownerId), eq(orders.status, 'open')))
  if (!open && (await loadSettings(ctx)).qrOrderingOnlyOpenTable) {
    throw conflict('table_not_open', 'Pídele a tu mesera que abra la mesa para poder pedir desde aquí.')
  }
  const opened = !open
  const orderId = open?.id ?? (await createOrder(ctx, { channel: 'qr', tableId: ownerId })).id

  const added = await addItems(
    ctx,
    orderId,
    items.map((i) => ({ productId: i.productId, qty: i.qty, modifierIds: i.modifierIds, notes: i.note || null }))
  )
  // Solo lo que llegó en esta petición: los borradores de la mesera en la misma orden no se tocan
  const sentResult = await sendOrder(ctx, orderId, { itemIds: added.itemIds })

  const rows = await ctx.tx
    .select({ id: orderItems.id, name: orderItems.nameSnapshot, qty: orderItems.qty, lineTotal: orderItems.lineTotal })
    .from(orderItems)
    .where(inArray(orderItems.id, added.itemIds))
  const byId = new Map(rows.map((r) => [r.id, r]))
  const sent = sentResult.sent.map((id) => byId.get(id)!).filter(Boolean)
  const result: QrOrderResult = {
    tableLabel: table.label,
    opened,
    sent: sent.map((r) => ({ name: r.name, qty: r.qty })),
    rejected: sentResult.rejected.map((r) => ({ name: byId.get(r.itemId)?.name ?? '', qty: byId.get(r.itemId)?.qty ?? 0, reason: r.reason })),
    total: sent.reduce((n, r) => n + r.lineTotal, 0)
  }
  if (opened && result.sent.length === 0) throw new NothingSent(result)

  if (result.sent.length) {
    // Aviso para la mesera: el evento order.sent ya llega, pero no dice que lo pidió el cliente
    ctx.emit({
      type: 'order.qr_ordered',
      orderId,
      channels: [CH.waiter],
      payload: { orderId, tableId: table.id, tableLabel: table.label, opened, units: result.sent.reduce((n, r) => n + r.qty, 0) }
    })
  }
  return result
}
