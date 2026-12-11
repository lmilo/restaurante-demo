import { createHash } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { and, eq, ne, sql } from 'drizzle-orm'
import { COMP_REASON_LABEL, type CompReason, type PaymentMethod, type TaxCode, type TenantModules } from '../../shared/types'
import { lineAmounts } from '../domain/money'
import { ensureQrActor } from '../domain/qrOrders'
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
  demoUsers,
  photoFor
} from './seed-data'
import { dayProfile, hourWeight } from './seed-calendar'
import { provisionTenant, setCounters } from './provision'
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
    // Seguro: `table` sale de la lista fija de arriba, nunca de una entrada externa.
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
export async function seedTenant(ctx: TenantCtx, opts: { slug: string; history: boolean; now?: Date; modules?: TenantModules }) {
  const { tx, tenantId } = ctx
  const id = (name: string) => stableId(`${opts.slug}:${name}`)
  const now = opts.now ?? new Date()
  const tz = DEMO_SETTINGS.timezone
  const modules = opts.modules ?? FIXTURE_MODULES

  const { locationId, userIds, stationIds, tableRows } = await provisionTenant(ctx, {
    slug: opts.slug,
    name: DEMO_TENANT.name,
    nit: DEMO_TENANT.nit,
    taxRegime: DEMO_TENANT.taxRegime,
    fiscalConfig: DEMO_FISCAL,
    settings: { ...DEMO_SETTINGS, modules },
    location: DEMO_LOCATION,
    users: demoUsers(modules.cashier),
    stations: DEMO_STATIONS,
    floorName: DEMO_FLOOR,
    tables: DEMO_TABLES,
    id,
    qrToken: (label) => qrFor(opts.slug, label)
  })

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
    const r = await seedHistory(ctx, { now, tz, modules, id, locationId, userIds, tableRows, stationIds, productIds, groupOptions })
    orderCount = r.orders
    fiscalCount = r.fiscal
  }
  await setCounters(ctx, { order_number: orderCount, fiscal_pos: fiscalCount })
  return { tenantId, orders: orderCount, fiscalDocuments: fiscalCount }
}

/**
 * Plan con el que `seedTenant` siembra cuando nadie dice otro: el de los tenants de prueba (con caja,
 * sin QR). El bar de demo se siembra con el plan que tiene (`seedDemo`).
 */
const FIXTURE_MODULES: TenantModules = { cashier: true, qrOrdering: false, publicMenu: false }

// ---------------------------------------------------------------- historial

const METHODS: [PaymentMethod, number][] = [
  ['efectivo', 32], ['datafono', 30], ['nequi', 18], ['daviplata', 5], ['breb', 10], ['transferencia', 5]
]
const DRINK_CATS = ['cocteles', 'cervezas', 'sangrias', 'malteadas', 'sodas', 'jugos', 'calientes']
// Hoy quedan libres la mesa del guion de /demo (4) y la que usa el smoke (3)
const FREE_TODAY = new Set(['3', '4'])

interface HistoryRefs {
  now: Date
  tz: string
  modules: TenantModules
  id: (name: string) => string
  locationId: string
  userIds: Record<string, string>
  tableRows: { id: string; label: string }[]
  stationIds: Record<string, string>
  productIds: Record<string, string>
  groupOptions: Record<string, { id: string; name: string; delta: number }[]>
}

type Product = (typeof DEMO_PRODUCTS)[number]
interface Line {
  p: Product
  qty: number
  seat: number | null
  round: number
  comp?: CompReason
  compNote?: string
}

/**
 * 31 días de operación hasta este momento, día por día según el calendario (seed-calendar.ts):
 * festivos y puentes, quincena, Halloween, partidos de Nacional y la promo de cada día.
 * Las órdenes de hoy que siguen en curso quedan abiertas, con lo ya enviado en barra o cocina.
 */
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
  const chance = (p: number) => rand() < p
  const bySku = (sku: string) => DEMO_PRODUCTS.find((p) => p.sku === sku)!
  const weighted = (cats: string[], boost: Record<string, number> = {}) =>
    DEMO_PRODUCTS.filter((p) => cats.includes(p.category) && !p.daily).map(
      (p) => [p, p.weight * (boost[p.sku] ?? boost[p.category] ?? 1)] as [Product, number]
    )
  const staff = refs.userIds
  const nowMs = refs.now.getTime()
  // Sin caja nadie cobra: no hay turnos, pagos ni documentos POS, y la mesera cierra la cuenta a mano
  const cashierOn = refs.modules.cashier
  // Con pedido por QR, parte de las mesas pide desde el celular: la orden la abre el usuario sistema
  const qrActor = refs.modules.qrOrdering ? await ensureQrActor(ctx) : null

  const orderRows: (typeof orders.$inferInsert)[] = []
  const itemRows: (typeof orderItems.$inferInsert)[] = []
  const modRows: (typeof orderItemModifiers.$inferInsert)[] = []
  const paymentRows: (typeof payments.$inferInsert)[] = []
  const sessionRows: (typeof cashSessions.$inferInsert)[] = []
  const fiscalRows: (typeof fiscalDocuments.$inferInsert)[] = []
  let orderNumber = 0
  let consecutive = DEMO_FISCAL.rangeFrom - 1

  for (let d = -30; d <= 0; d++) {
    const dayStart = startOfLocalDay(refs.now, refs.tz, d)
    const key = localDateKey(dayStart, refs.tz)
    const day = dayProfile(key)
    const isToday = d === 0
    const at = (minutes: number) => new Date(dayStart.getTime() + minutes * 60000)
    const sessionOpen = at(day.openHour * 60 - 30)
    // Hoy todavía no abre: ni turno ni ventas
    if (isToday && nowMs < sessionOpen.getTime()) continue
    const lastCharge = day.closeHour * 60 - 5
    const lastSeat = day.closeHour * 60 - 50
    const matchMin = day.match ? day.match.hour * 60 + day.match.minute : null

    // Entre semana floja atiende una mesera (se turnan por día); el martes Julián descansa y cobra Andrea
    const both = day.staffing === 'both'
    const soloWaiter = Number(key.slice(8)) % 2 ? staff.mesera1! : staff.mesera2!
    const cashier = day.weekday === 2 && !day.holiday && !isToday ? staff.admin! : staff.cajero
    const waiterFor = (tableLabel: string | null, k: number) =>
      !both ? soloWaiter : tableLabel ? (Number(tableLabel) <= 12 ? staff.mesera1! : staff.mesera2!) : k % 2 ? staff.mesera1! : staff.mesera2!

    const drinkBoost: Record<string, number> = {}
    if (day.promo === 'lunes') drinkBoost.malteadas = 3
    if (day.promo === 'martes') drinkBoost['COC-MAR'] = 3.5
    if (day.weekday === 0 || day.holiday) Object.assign(drinkBoost, { jugos: 1.6, calientes: 2 })
    if (day.match) Object.assign(drinkBoost, { cervezas: 1.6, jugos: 0.6, sodas: 0.7 })
    if (day.halloween) Object.assign(drinkBoost, { cocteles: 1.7, 'COC-SOL': 3, 'COC-CHJ': 2.5, calientes: 0.3 })
    const drinks = weighted(DRINK_CATS, drinkBoost)
    const buckets = weighted(['cubetazos', 'licores'], day.payday ? { licores: 2 } : {})
    if (day.match) buckets.push([bySku('CUB-PAR'), 12])
    const snacks = weighted(['picar'])
    let matchQuota = bySku('CUB-PAR').portions ?? 10

    const hours: [number, number][] = []
    for (let h = day.openHour; h < day.closeHour; h++) hours.push([h, hourWeight(day, h)])
    const count = Math.round(day.volume * (0.88 + rand() * 0.24))
    const arrivals = Array.from({ length: count }, () => Math.min(pickWeighted(hours) * 60 + between(0, 59), lastSeat)).sort((a, b) => a - b)

    const busyUntil = new Map<string, number>()
    const tabsOfDay = new Set<string>()
    const sessionId = refs.id(`history:session:${d}`)
    let cashTotal = 0

    for (const [k, openMin] of arrivals.entries()) {
      const openedAt = new Date(at(openMin).getTime() + between(0, 59) * 1000)
      const firstSend = openMin + between(2, 6)
      // Hoy: quien llega en este momento todavía no ha pedido
      if (isToday && at(firstSend).getTime() > nowMs) continue
      const inMatch = matchMin !== null && openMin >= matchMin - 90 && openMin <= matchMin + 60
      const roll = rand()
      let channel: 'mesa' | 'barra' | 'llevar' | 'qr' = roll < (inMatch ? 0.72 : 0.8) ? 'mesa' : roll < 0.95 ? 'barra' : 'llevar'
      let stay = channel === 'llevar' ? between(10, 20) : channel === 'barra' ? between(25, 100) : between(50, 140)
      // El que llega al partido se queda hasta el pitazo final
      if (inMatch && channel !== 'llevar') stay = Math.max(stay, matchMin! + 115 - openMin + between(0, 20))
      // Al cierre, las últimas cuentas se cobran escalonadas, no todas en el mismo minuto
      const closeMin = Math.min(openMin + stay, lastCharge - between(0, 25))
      stay = closeMin - openMin
      const closedAt = at(closeMin)
      const live = isToday && closedAt.getTime() > nowMs
      if (live && channel === 'llevar') continue

      let table: { id: string; label: string } | null = null
      if (channel === 'mesa') {
        const free = refs.tableRows.filter((t) => (busyUntil.get(t.label) ?? 0) + 5 <= openMin && !(isToday && FREE_TODAY.has(t.label)))
        if (free.length) table = free[between(0, free.length - 1)]!
        else channel = 'barra'
      }
      // El cliente de una mesa pide por QR en 1 de cada 4 casos; el partido pesa más en la mesera
      if (table && qrActor && chance(inMatch ? 0.15 : 0.25)) channel = 'qr'
      if (table) busyUntil.set(table.label, closeMin)
      const isTable = channel === 'mesa' || channel === 'qr'
      const byQr = channel === 'qr'

      const guests = isTable ? between(2, day.match || day.halloween ? 6 : 5) : channel === 'barra' ? between(1, 2) : 1
      const rounds = channel === 'llevar' ? 1 : Math.max(1, Math.min(byQr ? 2 : 4, Math.round(stay / 45)))
      const roundGap = rounds > 1 ? Math.floor((stay - 20) / rounds) : 0
      const bucketChance = inMatch ? 0.55 : day.promo === 'miercoles' ? 0.5 : day.payday ? 0.35 : 0.25
      const pickBucket = () => {
        let b = pickWeighted(buckets)
        if (b.sku === 'CUB-PAR' && (!inMatch || matchQuota <= 0)) b = bySku('CUB-SEI')
        if (b.sku === 'CUB-PAR') matchQuota -= 1
        return b
      }

      const lines: Line[] = []
      for (let r = 0; r < rounds; r++) {
        if (isTable && guests >= 3 && chance(bucketChance)) lines.push({ p: pickBucket(), qty: 1, seat: null, round: r })
        else for (let g = 0; g < guests; g++) if (chance(r === 0 ? 0.9 : 0.7)) lines.push({ p: pickWeighted(drinks), qty: 1, seat: isTable ? g + 1 : null, round: r })
        const snackP = r === 0 ? (day.weekday === 0 || day.holiday ? 0.65 : 0.5) : 0.18
        if (channel !== 'barra' && chance(snackP)) lines.push({ p: pickWeighted(snacks), qty: guests >= 4 ? 2 : 1, seat: null, round: r })
      }
      if (!lines.length) lines.push({ p: pickWeighted(drinks), qty: 1, seat: null, round: 0 })

      // Promos de regalo: compras X y te dan Y (la línea de regalo va en cortesía)
      const gifts: Line[] = []
      const gift = (sku: string, round: number, comp: CompReason, qty = 1, compNote?: string) =>
        gifts.push({ p: bySku(sku), qty, seat: null, round, comp, compNote })
      if (channel !== 'llevar' && !byQr) {
        for (const l of lines) {
          if (day.promo === 'lunes' && l.p.category === 'malteadas') gift('SOD-SAB', l.round, 'promo')
          if (day.promo === 'martes' && l.p.sku === 'COC-MAR') gift('COC-LAG', l.round, 'promo')
          if (day.promo === 'miercoles' && l.p.sku === 'CUB-SEI') chance(0.5) ? gift('CER-BUD', l.round, 'promo', 2) : gift('PIC-EMP', l.round, 'promo')
          if (inMatch && (l.p.sku === 'CUB-SEI' || l.p.sku === 'LIC-AGU')) gift('PIC-EMP', l.round, 'partido')
        }
        if (chance(0.02)) gift(chance(0.5) ? 'CAL-TIN' : 'SOD-SAB', 0, 'casa')
        if (day.halloween && isTable && chance(0.05)) gift('COC-COT', rounds - 1, 'otro', 1, 'Concurso de disfraces')
      }
      lines.push(...gifts)

      const tableLabel = table?.label ?? null
      const waiter = waiterFor(tableLabel, k)
      // El pedido QR lo firma el usuario sistema; la mesera igual cierra la mesa
      const orderer = byQr ? qrActor! : waiter
      const billRequestedAt = cashierOn && isTable ? at(closeMin - between(5, 10)) : null
      let allPicked = true
      let orderTotal = 0
      let orderTax = 0
      const fiscalLines = []
      for (const [li, line] of lines.entries()) {
        const sentAt = new Date(at(firstSend + line.round * roundGap + (line.round ? between(0, 4) : 0)).getTime() + between(0, 59) * 1000)
        if (live && sentAt.getTime() > nowMs) continue
        const late = chance(0.07) ? between(5, 10) : 0
        const readyAt = sentAt.getTime() + (between(line.p.prep[0], line.p.prep[1]) + late) * 60000 + between(0, 59) * 1000
        // Recogido en el pase entre 1 y 3 min después de que quedó listo, antes de cobrar
        const pickedUpMs = Math.max(sentAt.getTime() + 60000, Math.min(readyAt + between(1, 3) * 60000, closedAt.getTime() - 3 * 60000))
        const pickedUp = !live || pickedUpMs <= nowMs
        if (!pickedUp) allPicked = false

        const itemId = refs.id(`history:item:${d}:${k}:${li}`)
        const chosen: { id: string; groupId: string; group: string; name: string; delta: number }[] = []
        for (const gk of line.p.groups ?? []) {
          const g = DEMO_GROUPS.find((x) => x.key === gk)!
          const opts = refs.groupOptions[gk]!
          if (g.min > 0 || chance(0.2)) {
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
        const cat = DEMO_CATEGORIES.find((c) => c.key === line.p.category)!
        itemRows.push({
          id: itemId,
          tenantId,
          orderId: refs.id(`history:order:${d}:${k}`),
          productId: refs.productIds[line.p.sku]!,
          nameSnapshot: line.p.name,
          unitPriceSnapshot: line.p.price,
          qty: line.qty,
          taxCodeSnapshot: taxCode,
          taxRateBps: a.taxRateBps,
          lineTotal,
          taxAmount,
          course: 1,
          seat: byQr ? null : line.seat,
          status: pickedUp ? 'picked_up' : 'sent',
          stationId: refs.stationIds[cat.station]!,
          sendBatchId: refs.id(`history:batch:${d}:${k}:${line.round}`),
          createdBy: orderer,
          createdAt: new Date(Math.max(openedAt.getTime(), sentAt.getTime() - between(0, 2) * 60000)),
          sentAt,
          pickedUpAt: pickedUp ? new Date(pickedUpMs) : null,
          ...(line.comp ? { compReason: line.comp, compNote: line.compNote ?? null, compBy: waiter, compAt: sentAt, compValue: a.lineTotal } : {})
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

      let tabName: string | null = null
      if (channel === 'barra') {
        const base = DEMO_TAB_NAMES[between(0, DEMO_TAB_NAMES.length - 1)]!
        tabName = tabsOfDay.has(base) ? `${base} ${k}` : base
        tabsOfDay.add(tabName)
      }
      orderNumber += 1
      const orderId = refs.id(`history:order:${d}:${k}`)
      orderRows.push({
        id: orderId,
        tenantId,
        locationId: refs.locationId,
        number: orderNumber,
        tableId: table?.id ?? null,
        channel,
        tabName,
        status: live ? 'open' : 'closed',
        guests,
        note: inMatch && isTable && !byQr && chance(0.3) ? 'Llegan para el partido' : null,
        openedBy: orderer,
        openedAt,
        billRequestedAt: billRequestedAt && (!live || (allPicked && billRequestedAt.getTime() <= nowMs)) ? billRequestedAt : null,
        closedAt: live ? null : closedAt
      })
      if (live || !cashierOn) continue

      // Propina voluntaria: menos frecuente que en restaurante; 10 % de la base sin INC
      const base = orderTotal - orderTax
      const tip = chance(isTable ? (day.payday || day.halloween ? 0.55 : 0.42) : 0.08) ? Math.round((base * 0.1) / 100) * 100 : 0
      const split = isTable && guests > 1 && chance(guests >= 4 ? 0.4 : 0.2)
      const ways = split ? Math.min(guests, between(2, 3)) : 1
      const parts = Array.from({ length: ways }, (_, i) => Math.floor(orderTotal / ways) + (i < orderTotal % ways ? 1 : 0))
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
          splitKind: split ? `equal:${ways}` : 'full',
          method,
          amount,
          tipAmount: t,
          receivedAmount: received,
          changeAmount: change,
          reference,
          createdBy: cashier!,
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
        order: { id: orderId, number: orderNumber, channel, tableLabel, tabName },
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

    if (!cashierOn) continue
    // Turno del día: los anteriores cerrados con arqueo; el de hoy queda abierto para la demo
    const opening = 200000
    const expected = opening + cashTotal
    const diff = isToday ? null : [0, 0, 0, 0, -2000, 1000, -500][between(0, 6)]!
    sessionRows.push({
      id: sessionId,
      tenantId,
      locationId: refs.locationId,
      openedBy: cashier!,
      openedAt: sessionOpen,
      openingFloat: opening,
      closedBy: isToday ? null : cashier!,
      closedAt: isToday ? null : at(Math.min(day.closeHour * 60 + 15, 24 * 60 - 2)),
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
      // El plan es del proveedor: si el bar de demo ya existe se siembra con el que tiene, no con el de la semilla
      const [existing] = await ctx.tx.select({ modules: tenants.modules }).from(tenants).where(eq(tenants.id, ctx.tenantId))
      await resetTenantData(ctx)
      const result = await seedTenant(ctx, { slug: DEMO_TENANT_SLUG, history: opts.history ?? true, modules: existing?.modules ?? DEMO_SETTINGS.modules })
      // Los tokens de marco emitidos antes del reinicio dejan de valer (server/utils/demoFrame.ts)
      await nextCounter(ctx.tx, ctx.tenantId, 'demo_epoch')
      ctx.emit({ type: 'demo.reset', channels: ['waiter', 'menu', 'cashier', 'dashboard', 'kitchen'], payload: {} })
      return result
    },
    { db: opts.db, actorId: opts.actorId ?? null }
  )
}
