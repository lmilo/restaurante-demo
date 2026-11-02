import { createHash } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { and, ne, sql } from 'drizzle-orm'
import { COMP_REASON_LABEL, type CompReason, type PaymentMethod, type TaxCode } from '../../shared/types'
import { lineAmounts } from '../domain/money'
import { localDateKey, startOfLocalDay } from '../domain/time'
import { buildSimulatedPos } from '../fiscal/simulated'
import type { Db } from './client'
import {
  cashSessions,
  categories,
  counters,
  diningTables,
  fiscalDocuments,
  floors,
  locations,
  modifierGroups,
  modifiers,
  orderItemModifiers,
  orderItems,
  orders,
  payments,
  productModifierGroups,
  products,
  quickNotes,
  stations,
  tenants,
  users
} from './schema'
import {
  DEMO_CATEGORIES,
  DEMO_COMP_REASONS,
  DEMO_FISCAL,
  DEMO_FLOOR,
  DEMO_GROUPS,
  DEMO_LOCATION,
  DEMO_PRODUCTS,
  DEMO_QUICK_NOTES,
  DEMO_SETTINGS,
  DEMO_STATIONS,
  DEMO_TABLES,
  DEMO_TENANT,
  DEMO_TAB_NAMES,
  DEMO_TENANT_SLUG,
  DEMO_USERS,
  photoFor
} from './seed-data'
import { nextCounter, withTenant, type TenantCtx } from './tenant'

/** UUID estable a partir de un nombre: la semilla siempre produce los mismos IDs (y los mismos QR) */
export function stableId(name: string): string {
  const h = createHash('sha256').update(`restaurante-demo:${name}`).digest('hex')
  const variant = ((parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`
}

export const DEMO_TENANT_ID = stableId('tenant:demo')

/** QR estable por mesa para que los enlaces de la demo no cambien entre reinicios */
const qrFor = (tenantSlug: string, label: string) =>
  createHash('sha256').update(`qr:${tenantSlug}:${label}`).digest('base64url').slice(0, 22)

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Borra los datos del tenant (salvo la fila del tenant y los contadores de eventos
 * y de época de demo, para que seq siga creciendo y los clientes SSE no se confundan).
 * Solo para la semilla y el reinicio de demo.
 */
export async function resetTenantData(ctx: TenantCtx) {
  const { tx } = ctx
  // Pagos, documentos, movimientos y eventos son de solo inserción para la app (0005):
  // los borra una función del dueño que solo actúa sobre el tenant de demo
  await tx.execute(sql`select app_reset_append_only()`)
  // Orden inverso de dependencias; RLS limita todo al tenant actual
  for (const table of [
    'cash_sessions',
    'order_item_modifiers',
    'order_items',
    'orders',
    'idempotency_keys',
    'login_throttle',
    'product_modifier_groups',
    'quick_notes',
    'modifiers',
    'modifier_groups',
    'products',
    'categories'
  ]) {
    await tx.execute(sql.raw(`delete from ${table}`))
  }
  await tx.update(diningTables).set({ parentTableId: null })
  await tx.execute(sql`delete from tables`)
  await tx.execute(sql`delete from floors`)
  await tx.execute(sql`delete from stations`)
  await tx.execute(sql`delete from users`)
  await tx.execute(sql`delete from locations`)
  // `events` sigue creciendo (los clientes SSE no retroceden) y `demo_epoch` revoca los tokens de marco
  await tx.delete(counters).where(and(ne(counters.name, 'events'), ne(counters.name, 'demo_epoch')))
}

async function insertChunks<T>(rows: T[], insert: (chunk: T[]) => Promise<unknown>, size = 500) {
  for (let i = 0; i < rows.length; i += size) await insert(rows.slice(i, i + size))
}

/** Siembra un tenant completo dentro de la transacción del ctx. */
export async function seedTenant(ctx: TenantCtx, opts: { slug: string; history: boolean; now?: Date }) {
  const { tx, tenantId } = ctx
  const id = (name: string) => stableId(`${opts.slug}:${name}`)
  const now = opts.now ?? new Date()
  const tz = DEMO_SETTINGS.timezone

  await tx
    .insert(tenants)
    .values({ id: tenantId, slug: opts.slug, ...DEMO_TENANT, fiscalProvider: 'simulated', fiscalConfig: DEMO_FISCAL, settings: DEMO_SETTINGS })
    .onConflictDoUpdate({
      target: tenants.id,
      set: { name: DEMO_TENANT.name, nit: DEMO_TENANT.nit, fiscalConfig: DEMO_FISCAL, settings: DEMO_SETTINGS }
    })

  const locationId = id('location')
  await tx.insert(locations).values({ id: locationId, tenantId, name: DEMO_LOCATION.name, address: DEMO_LOCATION.address })

  const userIds: Record<string, string> = {}
  for (const u of DEMO_USERS) {
    userIds[u.key] = id(`user:${u.key}`)
    await tx.insert(users).values({ id: userIds[u.key], tenantId, name: u.name, role: u.role, pinHash: await bcrypt.hash(u.pin, 10) })
  }

  const stationIds: Record<string, string> = {}
  for (const s of DEMO_STATIONS) {
    stationIds[s.key] = id(`station:${s.key}`)
    await tx.insert(stations).values({ id: stationIds[s.key], tenantId, locationId, name: s.name, sort: s.sort })
  }

  const floorId = id('floor:salon')
  await tx.insert(floors).values({ id: floorId, tenantId, locationId, name: DEMO_FLOOR, sort: 1 })
  const tableRows = DEMO_TABLES.map((t, i) => ({
    id: id(`table:${t.label}`),
    tenantId,
    floorId,
    label: t.label,
    seats: t.seats,
    shape: t.shape,
    posX: t.posX,
    posY: t.posY,
    sort: i + 1,
    qrToken: qrFor(opts.slug, t.label)
  }))
  await tx.insert(diningTables).values(tableRows)

  const groupIds: Record<string, string> = {}
  const groupOptions: Record<string, { id: string; name: string; delta: number }[]> = {}
  for (const [gi, g] of DEMO_GROUPS.entries()) {
    groupIds[g.key] = id(`group:${g.key}`)
    await tx.insert(modifierGroups).values({ id: groupIds[g.key], tenantId, name: g.name, minSelect: g.min, maxSelect: g.max, sort: gi })
    groupOptions[g.key] = g.options.map((o, oi) => ({ id: id(`modifier:${g.key}:${oi}`), name: o.name, delta: o.delta ?? 0 }))
    await tx.insert(modifiers).values(
      groupOptions[g.key]!.map((o, sort) => ({ id: o.id, tenantId, groupId: groupIds[g.key]!, name: o.name, priceDelta: o.delta, sort }))
    )
  }

  const categoryIds: Record<string, string> = {}
  for (const [ci, c] of DEMO_CATEGORIES.entries()) {
    categoryIds[c.key] = id(`category:${c.key}`)
    await tx.insert(categories).values({ id: categoryIds[c.key], tenantId, name: c.name, sort: ci + 1, defaultStationId: stationIds[c.station] })
  }

  const productIds: Record<string, string> = {}
  for (const [pi, p] of DEMO_PRODUCTS.entries()) {
    productIds[p.sku] = id(`product:${p.sku}`)
    const cat = DEMO_CATEGORIES.find((c) => c.key === p.category)!
    await tx.insert(products).values({
      id: productIds[p.sku],
      tenantId,
      categoryId: categoryIds[p.category]!,
      name: p.name,
      description: p.description,
      allergens: p.allergens ?? [],
      price: p.price,
      taxCode: p.taxCode ?? 'INC8',
      stationId: stationIds[cat.station]!,
      sort: pi + 1,
      sku: p.sku,
      imageUrl: photoFor(p.name),
      portionsLeft: p.portions ?? null,
      isDaily: p.daily ?? false
    })
    if (p.groups?.length) {
      await tx
        .insert(productModifierGroups)
        .values(p.groups.map((g, sort) => ({ tenantId, productId: productIds[p.sku]!, groupId: groupIds[g]!, sort })))
    }
  }

  await tx.insert(quickNotes).values(
    DEMO_QUICK_NOTES.map((n, sort) => ({
      id: id(`quick_note:${sort}`),
      tenantId,
      text: n.text,
      scope: n.scope,
      categoryId: n.scope === 'category' ? categoryIds[n.target!]! : null,
      productId: n.scope === 'product' ? productIds[n.target!]! : null,
      sort
    }))
  )

  let orderCount = 0
  let fiscalCount = 0
  if (opts.history) {
    const r = await seedHistory(ctx, { now, tz, id, locationId, userIds, tableRows, stationIds, productIds, groupOptions })
    orderCount = r.orders
    fiscalCount = r.fiscal
  }
  for (const [name, value] of [
    ['order_number', orderCount],
    ['fiscal_pos', fiscalCount]
  ] as const) {
    await tx.insert(counters).values({ tenantId, name, value }).onConflictDoUpdate({ target: [counters.tenantId, counters.name], set: { value } })
  }
  return { tenantId, orders: orderCount, fiscalDocuments: fiscalCount }
}

// ---------------------------------------------------------------- historial

// Bar: abre en la tarde, pico de noche (y de partido)
const HOUR_WEIGHTS: [number, number][] = [
  [14, 2], [15, 3], [16, 5], [17, 6], [18, 8], [19, 10], [20, 12], [21, 10], [22, 6]
]
// Domingo..sábado: fin de semana y miércoles de cubetazo más altos
const DAY_BASE = [40, 14, 16, 24, 22, 40, 46]
const METHODS: [PaymentMethod, number][] = [
  ['efectivo', 32], ['datafono', 30], ['nequi', 18], ['daviplata', 5], ['breb', 10], ['transferencia', 5]
]

interface HistoryRefs {
  now: Date
  tz: string
  id: (name: string) => string
  locationId: string
  userIds: Record<string, string>
  tableRows: { id: string; label: string }[]
  stationIds: Record<string, string>
  productIds: Record<string, string>
  groupOptions: Record<string, { id: string; name: string; delta: number }[]>
}

async function seedHistory(ctx: TenantCtx, refs: HistoryRefs) {
  const { tx, tenantId } = ctx
  const rand = mulberry32(20261102)
  const pickWeighted = <T>(list: [T, number][]): T => {
    const total = list.reduce((a, [, w]) => a + w, 0)
    let x = rand() * total
    for (const [v, w] of list) if ((x -= w) < 0) return v
    return list[list.length - 1]![0]
  }
  const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1))
  const byCat = (cats: string[]) => DEMO_PRODUCTS.filter((p) => cats.includes(p.category) && !p.daily).map((p) => [p, p.weight] as [typeof p, number])
  const drinks = byCat(['cocteles', 'cervezas', 'sangrias', 'malteadas', 'sodas', 'jugos', 'calientes'])
  const buckets = byCat(['cubetazos', 'licores'])
  const snacks = byCat(['picar'])
  const giftable = DEMO_PRODUCTS.filter((p) => ['PIC-EMP', 'SOD-SAB', 'COC-LAG', 'CER-BUD'].includes(p.sku))
  const waiters = [refs.userIds.mesera1!, refs.userIds.mesera2!]
  const cashier = refs.userIds.cajero!

  const orderRows: (typeof orders.$inferInsert)[] = []
  const itemRows: (typeof orderItems.$inferInsert)[] = []
  const modRows: (typeof orderItemModifiers.$inferInsert)[] = []
  const paymentRows: (typeof payments.$inferInsert)[] = []
  const sessionRows: (typeof cashSessions.$inferInsert)[] = []
  const fiscalRows: (typeof fiscalDocuments.$inferInsert)[] = []
  let orderNumber = 0
  let consecutive = DEMO_FISCAL.rangeFrom - 1
  const cutoff = new Date(refs.now.getTime() - 20 * 60000)

  for (let d = -30; d <= 0; d++) {
    const dayStart = startOfLocalDay(refs.now, refs.tz, d)
    const weekday = new Date(`${localDateKey(dayStart, refs.tz)}T12:00:00Z`).getUTCDay()
    const count = Math.round(DAY_BASE[weekday]! * (0.85 + rand() * 0.3))
    const sessionId = refs.id(`history:session:${d}`)
    const sessionOpen = new Date(dayStart.getTime() + 13 * 3600000)
    let cashTotal = 0
    const tabsOfDay = new Set<string>()

    for (let k = 0; k < count; k++) {
      const hour = pickWeighted(HOUR_WEIGHTS)
      const openedAt = new Date(dayStart.getTime() + hour * 3600000 + between(0, 59) * 60000 + between(0, 59) * 1000)
      const kindRoll = rand()
      const channel: 'mesa' | 'barra' | 'llevar' = kindRoll < 0.8 ? 'mesa' : kindRoll < 0.94 ? 'barra' : 'llevar'
      const isTable = channel === 'mesa'
      const closedAt = new Date(openedAt.getTime() + (channel === 'llevar' ? between(10, 20) : between(45, 150)) * 60000)
      if (closedAt > cutoff || openedAt < sessionOpen) continue
      orderNumber += 1
      const orderId = refs.id(`history:order:${d}:${k}`)
      const guests = isTable ? between(2, 5) : 1
      const lines: { p: (typeof DEMO_PRODUCTS)[number]; qty: number; seat: number | null; round: number; comp?: CompReason }[] = []
      // Rondas: cada persona pide algo de tomar; a veces la mesa va por cubetazo o media
      const rounds = channel === 'llevar' ? 1 : between(1, 3)
      for (let r = 0; r < rounds; r++) {
        if (isTable && rand() < 0.3) lines.push({ p: pickWeighted(buckets), qty: 1, seat: null, round: r })
        else for (let g = 0; g < guests; g++) if (rand() < 0.85) lines.push({ p: pickWeighted(drinks), qty: 1, seat: isTable ? g + 1 : null, round: r })
      }
      if (channel !== 'barra' && rand() < 0.55) lines.push({ p: pickWeighted(snacks), qty: between(1, 2), seat: null, round: 0 })
      if (!lines.length) lines.push({ p: pickWeighted(drinks), qty: 1, seat: null, round: 0 })
      // Promo de la semana (compras X, te regalan Y): una línea en cortesía
      if (channel !== 'llevar' && rand() < 0.12) {
        lines.push({ p: giftable[between(0, giftable.length - 1)]!, qty: 1, seat: null, round: 0, comp: pickWeighted(DEMO_COMP_REASONS) })
      }

      let orderTotal = 0
      let orderTax = 0
      const fiscalLines = []
      for (const [li, line] of lines.entries()) {
        const itemId = refs.id(`history:item:${d}:${k}:${li}`)
        const chosen: { id: string; groupId: string; group: string; name: string; delta: number }[] = []
        for (const gk of line.p.groups ?? []) {
          const g = DEMO_GROUPS.find((x) => x.key === gk)!
          const opts = refs.groupOptions[gk]!
          const n = g.min > 0 ? 1 : rand() < 0.2 ? 1 : 0
          for (let c = 0; c < n; c++) {
            const o = opts[between(0, opts.length - 1)]!
            chosen.push({ id: o.id, groupId: refs.id(`group:${gk}`), group: g.name, name: o.name, delta: o.delta })
          }
        }
        const taxCode: TaxCode = line.p.taxCode ?? 'INC8'
        const a = lineAmounts(line.p.price, chosen.map((c) => c.delta), line.qty, taxCode)
        const lineTotal = line.comp ? 0 : a.lineTotal
        const taxAmount = line.comp ? 0 : a.taxAmount
        orderTotal += lineTotal
        orderTax += taxAmount
        const sentAt = new Date(openedAt.getTime() + (between(2, 6) + line.round * between(25, 40)) * 60000)
        const late = rand() < 0.07 ? between(5, 10) : 0
        const readyAt = new Date(sentAt.getTime() + (between(line.p.prep[0], line.p.prep[1]) + late) * 60000 + between(0, 59) * 1000)
        const cat = DEMO_CATEGORIES.find((c) => c.key === line.p.category)!
        const waiter = waiters[k % 2]!
        itemRows.push({
          id: itemId,
          tenantId,
          orderId,
          productId: refs.productIds[line.p.sku]!,
          nameSnapshot: line.p.name,
          unitPriceSnapshot: line.p.price,
          qty: line.qty,
          taxCodeSnapshot: taxCode,
          taxRateBps: a.taxRateBps,
          lineTotal,
          taxAmount,
          course: 1,
          seat: line.seat,
          status: 'picked_up',
          stationId: refs.stationIds[cat.station]!,
          sendBatchId: refs.id(`history:batch:${d}:${k}:${line.round}`),
          createdBy: waiter,
          createdAt: openedAt,
          sentAt,
          // Recogido en el pase entre 1 y 3 min después de que quedó listo
          pickedUpAt: new Date(readyAt.getTime() + between(1, 3) * 60000),
          ...(line.comp ? { compReason: line.comp, compBy: waiter, compAt: sentAt, compValue: a.lineTotal } : {})
        })
        for (const c of chosen) {
          modRows.push({
            id: refs.id(`history:mod:${d}:${k}:${li}:${c.id}`),
            tenantId,
            orderItemId: itemId,
            modifierId: c.id,
            groupId: c.groupId,
            groupNameSnapshot: c.group,
            nameSnapshot: c.name,
            priceDeltaSnapshot: c.delta
          })
        }
        fiscalLines.push({
          code: line.p.sku,
          description: line.comp ? `${line.p.name} (cortesía)` : line.p.name,
          qty: line.qty,
          unitPrice: line.comp ? 0 : a.unitWithMods,
          total: lineTotal,
          taxCode,
          taxRateBps: a.taxRateBps,
          taxAmount,
          courtesy: line.comp ? { reason: COMP_REASON_LABEL[line.comp], listValue: a.lineTotal } : null
        })
      }

      const table = isTable ? refs.tableRows[between(0, refs.tableRows.length - 1)]! : null
      let tabName: string | null = null
      if (channel === 'barra') {
        const base = DEMO_TAB_NAMES[between(0, DEMO_TAB_NAMES.length - 1)]!
        tabName = tabsOfDay.has(base) ? `${base} ${k}` : base
        tabsOfDay.add(tabName)
      }
      orderRows.push({
        id: orderId,
        tenantId,
        locationId: refs.locationId,
        number: orderNumber,
        tableId: table?.id ?? null,
        channel,
        tabName,
        status: 'closed',
        guests,
        openedBy: waiters[k % 2]!,
        openedAt,
        billRequestedAt: isTable ? new Date(closedAt.getTime() - 6 * 60000) : null,
        closedAt
      })

      // Propina voluntaria: menos frecuente que en restaurante; 10 % de la base sin INC
      const base = orderTotal - orderTax
      const tip = rand() < (isTable ? 0.45 : 0.08) ? Math.round((base * 0.1) / 100) * 100 : 0
      const split = isTable && guests > 1 && rand() < 0.25
      const parts = split ? [Math.ceil(orderTotal / 2), orderTotal - Math.ceil(orderTotal / 2)] : [orderTotal]
      const chargeId = refs.id(`history:charge:${d}:${k}`)
      const fiscalPayments = []
      for (const [pi, amount] of parts.entries()) {
        if (amount <= 0) continue
        const method = pickWeighted(METHODS)
        const t = pi === 0 ? tip : 0
        let received: number | null = null
        let change = 0
        if (method === 'efectivo') {
          received = Math.ceil((amount + t) / 10000) * 10000
          change = received - amount - t
          cashTotal += amount + t
        }
        const reference = method === 'efectivo' ? null : `REF${between(100000, 999999)}`
        paymentRows.push({
          id: refs.id(`history:payment:${d}:${k}:${pi}`),
          tenantId,
          orderId,
          cashSessionId: sessionId,
          chargeId: split ? refs.id(`history:charge:${d}:${k}:${pi}`) : chargeId,
          splitKind: split ? 'equal:2' : 'full',
          method,
          amount,
          tipAmount: t,
          receivedAmount: received,
          changeAmount: change,
          reference,
          createdBy: cashier,
          createdAt: new Date(closedAt.getTime() - 60000)
        })
        fiscalPayments.push({ method, amount, tipAmount: t, reference })
      }

      consecutive += 1
      const number = `${DEMO_FISCAL.prefix}${consecutive}`
      const doc = buildSimulatedPos({
        number,
        consecutive,
        issuedAt: closedAt,
        timezone: refs.tz,
        seller: { name: DEMO_TENANT.name, nit: DEMO_TENANT.nit, taxRegime: DEMO_TENANT.taxRegime },
        config: DEMO_FISCAL,
        order: { id: orderId, number: orderNumber, channel, tableLabel: table?.label ?? null, tabName },
        lines: fiscalLines,
        payments: fiscalPayments
      })
      fiscalRows.push({
        id: refs.id(`history:fiscal:${d}:${k}`),
        tenantId,
        orderId,
        type: doc.type,
        provider: doc.provider,
        number,
        cudeCufe: doc.cude,
        qrUrl: doc.qrUrl,
        status: doc.status,
        payload: doc.payload,
        issuedAt: closedAt
      })
    }

    // Turno del día: los anteriores cerrados con arqueo; el de hoy queda abierto para la demo
    const opening = 200000
    const expected = opening + cashTotal
    const isToday = d === 0
    const diff = isToday ? null : [0, 0, 0, 0, -2000, 1000, -500][between(0, 6)]!
    sessionRows.push({
      id: sessionId,
      tenantId,
      locationId: refs.locationId,
      openedBy: cashier,
      openedAt: sessionOpen,
      openingFloat: opening,
      closedBy: isToday ? null : cashier,
      closedAt: isToday ? null : new Date(dayStart.getTime() + 23.9 * 3600000),
      countedCash: isToday ? null : expected + diff!,
      expectedCash: isToday ? null : expected,
      difference: diff,
      notes: isToday || diff === 0 ? null : 'Diferencia menor en el arqueo'
    })
  }

  await insertChunks(sessionRows, (c) => tx.insert(cashSessions).values(c))
  await insertChunks(orderRows, (c) => tx.insert(orders).values(c))
  await insertChunks(itemRows, (c) => tx.insert(orderItems).values(c))
  await insertChunks(modRows, (c) => tx.insert(orderItemModifiers).values(c))
  await insertChunks(paymentRows, (c) => tx.insert(payments).values(c))
  await insertChunks(fiscalRows, (c) => tx.insert(fiscalDocuments).values(c), 200)
  return { orders: orderRows.length, fiscal: fiscalRows.length }
}

/** Reinicia el tenant de demo a la semilla. Idempotente. */
export async function seedDemo(opts: { db?: Db; history?: boolean; actorId?: string | null } = {}) {
  return withTenant(
    DEMO_TENANT_ID,
    async (ctx) => {
      await resetTenantData(ctx)
      const result = await seedTenant(ctx, { slug: DEMO_TENANT_SLUG, history: opts.history ?? true })
      // Los tokens de marco emitidos antes del reinicio dejan de valer (server/utils/demoFrame.ts)
      await nextCounter(ctx.tx, ctx.tenantId, 'demo_epoch')
      ctx.emit({ type: 'demo.reset', channels: ['waiter', 'menu', 'cashier', 'dashboard', 'kitchen'], payload: {} })
      return result
    },
    { db: opts.db, actorId: opts.actorId ?? null }
  )
}
