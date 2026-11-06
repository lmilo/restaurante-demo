import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSchema,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid
} from 'drizzle-orm/pg-core'
import type { TenantModules, TenantSettings, FiscalConfig, PosDocumentPayload } from '../../shared/types'

/**
 * Reglas del modelo (ver docs/investigacion/03 §3.1 y §3.4):
 * - tenant_id en TODAS las tablas, también las hijas.
 * - Cada tabla padre expone UNIQUE (tenant_id, id) para que las FK hijas sean
 *   compuestas: es imposible apuntar a una fila de otro tenant.
 * - Dinero en enteros COP. Nada se borra: se anula con motivo.
 * - RLS + FORCE se activan en la migración 0001 (SQL a mano).
 */

export const roleEnum = pgEnum('user_role', ['admin', 'cajero', 'mesero', 'cocina'])
export const taxCodeEnum = pgEnum('tax_code', ['INC8', 'IVA19', 'EXCL'])
/** barra = cuenta a nombre del cliente sin mesa, que se consume en el local (como «para llevar», pero se queda) */
export const channelEnum = pgEnum('order_channel', ['mesa', 'llevar', 'qr', 'barra'])
export const orderStatusEnum = pgEnum('order_status', ['open', 'closed', 'void'])
/**
 * Flujo del ítem (cocina cero clics): draft → sent (la mesera envía y aparece
 * en cocina) → picked_up (la mesera lo recoge en el pase y sale de la pantalla).
 * Fuera del flujo: void (anulado con motivo) y rejected_sold_out (agotado al enviar).
 */
export const itemStatusEnum = pgEnum('item_status', ['draft', 'sent', 'picked_up', 'void', 'rejected_sold_out'])
export const paymentMethodEnum = pgEnum('payment_method', [
  'efectivo',
  'datafono',
  'nequi',
  'daviplata',
  'breb',
  'transferencia'
])
export const cashMovementTypeEnum = pgEnum('cash_movement_type', ['in', 'out'])
export const fiscalDocTypeEnum = pgEnum('fiscal_doc_type', ['pos_electronico', 'factura', 'nota_ajuste', 'interno'])
export const tableShapeEnum = pgEnum('table_shape', ['round', 'square', 'rect'])
export const quickNoteScopeEnum = pgEnum('quick_note_scope', ['global', 'category', 'product'])

const tenantId = () => uuid('tenant_id').notNull()
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  nit: text('nit').notNull(),
  taxRegime: text('tax_regime').notNull().default('responsable_inc'),
  fiscalProvider: text('fiscal_provider').notNull().default('simulated'),
  fiscalConfig: jsonb('fiscal_config').$type<FiscalConfig>().notNull(),
  /** Sin `modules`: viven en su propia columna, que solo el rol de plataforma puede escribir (0012) */
  settings: jsonb('settings').$type<Omit<TenantSettings, 'modules'>>().notNull(),
  /** Plan del restaurante: lo cambia solo el proveedor (restaurante_platform), la app solo lo lee */
  modules: jsonb('modules').$type<TenantModules>().notNull().default({ cashier: true, qrOrdering: false, publicMenu: false }),
  status: text('status').notNull().default('active'),
  statusChangedAt: timestamp('status_changed_at', { withTimezone: true }),
  createdAt: createdAt()
}, (t) => [check('tenants_status_chk', sql`${t.status} in ('active', 'past_due', 'suspended')`)])

/** Contadores por tenant (secuencia de eventos, consecutivo fiscal, número de orden). */
export const counters = pgTable(
  'counters',
  {
    tenantId: tenantId().references(() => tenants.id),
    name: text('name').notNull(),
    value: bigint('value', { mode: 'number' }).notNull().default(0)
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.name] })]
)

export const locations = pgTable(
  'locations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId().references(() => tenants.id),
    name: text('name').notNull(),
    address: text('address')
  },
  (t) => [unique('locations_tenant_id_uq').on(t.tenantId, t.id)]
)

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId().references(() => tenants.id),
    name: text('name').notNull(),
    role: roleEnum('role').notNull(),
    pinHash: text('pin_hash').notNull(),
    active: boolean('active').notNull().default(true),
    /** Sube al cambiar rol, PIN o estado: invalida las sesiones y tokens de marco emitidos antes */
    sessionVersion: integer('session_version').notNull().default(1),
    createdAt: createdAt()
  },
  (t) => [
    unique('users_tenant_id_uq').on(t.tenantId, t.id),
    // Dos activos con el mismo nombre se verían idénticos en la pantalla de acceso
    uniqueIndex('users_tenant_name_active_uq').on(t.tenantId, sql`lower(btrim(${t.name}))`).where(sql`${t.active}`)
  ]
)

/**
 * Freno de login persistente (compartido entre instancias y reinicios).
 * subject = `user:<id>` o `ip:<dirección>`; el bloqueo crece exponencialmente.
 */
export const loginThrottle = pgTable(
  'login_throttle',
  {
    tenantId: tenantId().references(() => tenants.id),
    subject: text('subject').notNull(),
    fails: integer('fails').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastFailAt: timestamp('last_fail_at', { withTimezone: true })
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.subject] })]
)

/**
 * Dispositivos autorizados: solo un aparato con la cookie `device` ve el teclado de PIN.
 * En BD va el sha256 del token, nunca el token. `session_id` es la única sesión viva
 * del aparato (un navegador = una cookie de sesión): el logout lo borra y una copia de
 * la cookie deja de servir. Nada se borra: se revoca. `created_by` sin FK porque el
 * reinicio de demo borra y recrea los usuarios (con los mismos IDs) y los aparatos se quedan.
 */
export const devices = pgTable(
  'devices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId().references(() => tenants.id),
    name: text('name').notNull(),
    tokenHash: text('token_hash').notNull(),
    sessionId: uuid('session_id'),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true })
  },
  (t) => [unique('devices_tenant_id_uq').on(t.tenantId, t.id), uniqueIndex('devices_token_hash_uq').on(t.tokenHash)]
)

/** Códigos de autorización de un solo uso (6 dígitos, 10 min); en BD solo el sha256 */
export const deviceEnrollCodes = pgTable(
  'device_enroll_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId().references(() => tenants.id),
    codeHash: text('code_hash').notNull(),
    name: text('name').notNull(),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    deviceId: uuid('device_id')
  },
  (t) => [
    index('device_enroll_codes_hash_idx').on(t.tenantId, t.codeHash),
    foreignKey({ columns: [t.tenantId, t.deviceId], foreignColumns: [devices.tenantId, devices.id] })
  ]
)

export const floors = pgTable(
  'floors',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    locationId: uuid('location_id').notNull(),
    name: text('name').notNull(),
    sort: integer('sort').notNull().default(0)
  },
  (t) => [
    unique('floors_tenant_id_uq').on(t.tenantId, t.id),
    foreignKey({ columns: [t.tenantId, t.locationId], foreignColumns: [locations.tenantId, locations.id] })
  ]
)

export const diningTables = pgTable(
  'tables',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    floorId: uuid('floor_id').notNull(),
    label: text('label').notNull(),
    seats: integer('seats').notNull().default(4),
    shape: tableShapeEnum('shape').notNull().default('square'),
    posX: integer('pos_x').notNull().default(0),
    posY: integer('pos_y').notNull().default(0),
    parentTableId: uuid('parent_table_id'),
    qrToken: text('qr_token').notNull(),
    active: boolean('active').notNull().default(true),
    sort: integer('sort').notNull().default(0)
  },
  (t) => [
    unique('tables_tenant_id_uq').on(t.tenantId, t.id),
    uniqueIndex('tables_tenant_label_uq').on(t.tenantId, sql`lower(btrim(${t.label}))`),
    // El token del QR se resuelve sin tenant (ruta pública), por eso es único global.
    // Es aleatorio de 128 bits: no filtra existencia entre tenants.
    uniqueIndex('tables_qr_token_uq').on(t.qrToken),
    foreignKey({ columns: [t.tenantId, t.floorId], foreignColumns: [floors.tenantId, floors.id] }),
    foreignKey({ columns: [t.tenantId, t.parentTableId], foreignColumns: [t.tenantId, t.id] })
  ]
)

export const stations = pgTable(
  'stations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    locationId: uuid('location_id').notNull(),
    name: text('name').notNull(),
    sort: integer('sort').notNull().default(0),
    /** Una estación con historia no se borra (order_items la referencia): se desactiva y deja de ofrecerse */
    active: boolean('active').notNull().default(true)
  },
  (t) => [
    unique('stations_tenant_id_uq').on(t.tenantId, t.id),
    uniqueIndex('stations_tenant_name_uq').on(t.tenantId, sql`lower(btrim(${t.name}))`),
    foreignKey({ columns: [t.tenantId, t.locationId], foreignColumns: [locations.tenantId, locations.id] })
  ]
)

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    name: text('name').notNull(),
    sort: integer('sort').notNull().default(0),
    defaultStationId: uuid('default_station_id'),
    active: boolean('active').notNull().default(true)
  },
  (t) => [
    unique('categories_tenant_id_uq').on(t.tenantId, t.id),
    uniqueIndex('categories_tenant_name_uq').on(t.tenantId, sql`lower(btrim(${t.name}))`),
    foreignKey({ columns: [t.tenantId, t.defaultStationId], foreignColumns: [stations.tenantId, stations.id] })
  ]
)

export const products = pgTable(
  'products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    categoryId: uuid('category_id').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    allergens: text('allergens').array().notNull().default(sql`'{}'::text[]`),
    price: integer('price').notNull(),
    taxCode: taxCodeEnum('tax_code').notNull().default('INC8'),
    stationId: uuid('station_id').notNull(),
    imageUrl: text('image_url'),
    sort: integer('sort').notNull().default(0),
    sku: text('sku'),
    /** false = retirado de la carta (no es "agotado") */
    isAvailable: boolean('is_available').notNull().default(true),
    /** Agotado manual hasta esta hora (inicio del día siguiente, hora local del tenant) */
    soldOutUntil: timestamp('sold_out_until', { withTimezone: true }),
    /** Porciones contadas ("platos del día"); null = sin contador. En 0 queda agotado */
    portionsLeft: integer('portions_left'),
    /** Plato del día: la UI lo muestra como etiqueta, no va en el nombre */
    isDaily: boolean('is_daily').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('products_tenant_id_uq').on(t.tenantId, t.id),
    uniqueIndex('products_tenant_name_uq').on(t.tenantId, sql`lower(btrim(${t.name}))`),
    index('products_tenant_category_idx').on(t.tenantId, t.categoryId),
    foreignKey({ columns: [t.tenantId, t.categoryId], foreignColumns: [categories.tenantId, categories.id] }),
    foreignKey({ columns: [t.tenantId, t.stationId], foreignColumns: [stations.tenantId, stations.id] })
  ]
)

export const modifierGroups = pgTable(
  'modifier_groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    name: text('name').notNull(),
    minSelect: integer('min_select').notNull().default(0),
    maxSelect: integer('max_select').notNull().default(1),
    sort: integer('sort').notNull().default(0),
    active: boolean('active').notNull().default(true)
  },
  (t) => [unique('modifier_groups_tenant_id_uq').on(t.tenantId, t.id)]
)

export const modifiers = pgTable(
  'modifiers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    groupId: uuid('group_id').notNull(),
    name: text('name').notNull(),
    priceDelta: integer('price_delta').notNull().default(0),
    sort: integer('sort').notNull().default(0),
    active: boolean('active').notNull().default(true)
  },
  (t) => [
    unique('modifiers_tenant_id_uq').on(t.tenantId, t.id),
    foreignKey({ columns: [t.tenantId, t.groupId], foreignColumns: [modifierGroups.tenantId, modifierGroups.id] })
  ]
)

export const productModifierGroups = pgTable(
  'product_modifier_groups',
  {
    tenantId: tenantId(),
    productId: uuid('product_id').notNull(),
    groupId: uuid('group_id').notNull(),
    sort: integer('sort').notNull().default(0)
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.productId, t.groupId] }),
    foreignKey({ columns: [t.tenantId, t.productId], foreignColumns: [products.tenantId, products.id] }),
    foreignKey({ columns: [t.tenantId, t.groupId], foreignColumns: [modifierGroups.tenantId, modifierGroups.id] })
  ]
)

/** Notas rápidas predefinidas ("sin cebolla", "salsa aparte") por producto, categoría o para toda la carta */
export const quickNotes = pgTable(
  'quick_notes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    text: text('text').notNull(),
    scope: quickNoteScopeEnum('scope').notNull(),
    categoryId: uuid('category_id'),
    productId: uuid('product_id'),
    sort: integer('sort').notNull().default(0),
    active: boolean('active').notNull().default(true)
  },
  (t) => [
    unique('quick_notes_tenant_id_uq').on(t.tenantId, t.id),
    index('quick_notes_tenant_scope_idx').on(t.tenantId, t.scope),
    foreignKey({ columns: [t.tenantId, t.categoryId], foreignColumns: [categories.tenantId, categories.id] }),
    foreignKey({ columns: [t.tenantId, t.productId], foreignColumns: [products.tenantId, products.id] })
  ]
)

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    locationId: uuid('location_id').notNull(),
    /** Número corto visible en la comanda (consecutivo por tenant) */
    number: integer('number').notNull(),
    tableId: uuid('table_id'),
    channel: channelEnum('channel').notNull(),
    status: orderStatusEnum('status').notNull().default('open'),
    guests: integer('guests'),
    /** Nota general de la orden ("cliente con afán") */
    note: text('note'),
    /** Nombre de la cuenta en barra ("Juan, camiseta roja"): obligatorio en barra, nulo en los demás canales */
    tabName: text('tab_name'),
    version: integer('version').notNull().default(1),
    openedBy: uuid('opened_by').notNull(),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    billRequestedAt: timestamp('bill_requested_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    voidedAt: timestamp('voided_at', { withTimezone: true }),
    voidedBy: uuid('voided_by'),
    voidReason: text('void_reason')
  },
  (t) => [
    unique('orders_tenant_id_uq').on(t.tenantId, t.id),
    unique('orders_tenant_number_uq').on(t.tenantId, t.number),
    index('orders_tenant_status_idx').on(t.tenantId, t.status),
    index('orders_tenant_closed_idx').on(t.tenantId, t.closedAt),
    // Una mesa tiene a lo sumo una orden abierta
    uniqueIndex('orders_one_open_per_table_uq')
      .on(t.tenantId, t.tableId)
      .where(sql`status = 'open' and table_id is not null`),
    // Dos cuentas abiertas en barra con el mismo nombre se confunden al cobrar
    uniqueIndex('orders_one_open_per_tab_uq')
      .on(t.tenantId, sql`lower(btrim(${t.tabName}))`)
      .where(sql`status = 'open' and tab_name is not null`),
    // Sin nombrar 'barra': un valor de enum recién agregado no se puede usar en la misma transacción de la migración
    check('orders_tab_name_only_barra', sql`(${t.channel} in ('mesa', 'llevar', 'qr')) = (${t.tabName} is null)`),
    foreignKey({ columns: [t.tenantId, t.locationId], foreignColumns: [locations.tenantId, locations.id] }),
    foreignKey({ columns: [t.tenantId, t.tableId], foreignColumns: [diningTables.tenantId, diningTables.id] }),
    foreignKey({ columns: [t.tenantId, t.openedBy], foreignColumns: [users.tenantId, users.id] }),
    foreignKey({ columns: [t.tenantId, t.voidedBy], foreignColumns: [users.tenantId, users.id] })
  ]
)

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderId: uuid('order_id').notNull(),
    productId: uuid('product_id').notNull(),
    nameSnapshot: text('name_snapshot').notNull(),
    /** Precio unitario del producto al momento de pedir (sin modificadores) */
    unitPriceSnapshot: integer('unit_price_snapshot').notNull(),
    qty: integer('qty').notNull(),
    taxCodeSnapshot: taxCodeEnum('tax_code_snapshot').notNull(),
    /** Tarifa en puntos básicos: 800 = 8 % */
    taxRateBps: integer('tax_rate_bps').notNull(),
    /** (unitario + modificadores) × cantidad, impuesto incluido */
    lineTotal: integer('line_total').notNull(),
    /** Impuesto contenido en line_total */
    taxAmount: integer('tax_amount').notNull(),
    notes: text('notes'),
    /** Notas rápidas elegidas (copia del texto al momento de pedir) */
    quickNotes: text('quick_notes').array().notNull().default(sql`'{}'::text[]`),
    /** Alergia: campo aparte para que cocina lo pinte destacado */
    hasAllergy: boolean('has_allergy').notNull().default(false),
    allergyNote: text('allergy_note'),
    course: integer('course').notNull().default(1),
    seat: integer('seat'),
    /** Curso retenido: cocina no lo prepara hasta que lo "disparen" */
    held: boolean('held').notNull().default(false),
    status: itemStatusEnum('status').notNull().default('draft'),
    stationId: uuid('station_id').notNull(),
    /** Agrupa los ítems enviados juntos: es el "ticket" de cocina */
    sendBatchId: uuid('send_batch_id'),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    firedAt: timestamp('fired_at', { withTimezone: true }),
    /** La mesera lo recogió en el pase: sale de la pantalla de cocina */
    pickedUpAt: timestamp('picked_up_at', { withTimezone: true }),
    /** Ya se avisó a la mesera que lleva demasiado sin recoger */
    pickupRemindedAt: timestamp('pickup_reminded_at', { withTimezone: true }),
    voidedAt: timestamp('voided_at', { withTimezone: true }),
    voidedBy: uuid('voided_by'),
    voidReason: text('void_reason'),
    /**
     * Cortesía: la línea se prepara como cualquier otra pero se cobra $0 y no suma INC
     * (line_total y tax_amount en 0). El precio de carta no se toca: unit_price_snapshot y los
     * modificadores siguen ahí, y comp_value guarda lo que habría costado (para el reporte).
     */
    compReason: text('comp_reason'),
    compNote: text('comp_note'),
    compBy: uuid('comp_by'),
    compAt: timestamp('comp_at', { withTimezone: true }),
    compValue: integer('comp_value')
  },
  (t) => [
    unique('order_items_tenant_id_uq').on(t.tenantId, t.id),
    index('order_items_tenant_order_idx').on(t.tenantId, t.orderId),
    index('order_items_tenant_station_status_idx').on(t.tenantId, t.stationId, t.status),
    foreignKey({ columns: [t.tenantId, t.orderId], foreignColumns: [orders.tenantId, orders.id] }),
    foreignKey({ columns: [t.tenantId, t.productId], foreignColumns: [products.tenantId, products.id] }),
    foreignKey({ columns: [t.tenantId, t.stationId], foreignColumns: [stations.tenantId, stations.id] }),
    foreignKey({ columns: [t.tenantId, t.createdBy], foreignColumns: [users.tenantId, users.id] }),
    foreignKey({ columns: [t.tenantId, t.voidedBy], foreignColumns: [users.tenantId, users.id] }),
    foreignKey({ columns: [t.tenantId, t.compBy], foreignColumns: [users.tenantId, users.id] }),
    check('order_items_qty_positive', sql`${t.qty} > 0`),
    check('order_items_amounts_non_negative', sql`${t.lineTotal} >= 0 and ${t.taxAmount} >= 0`),
    // Cortesía completa o nada: motivo de la lista, quién y cuándo, valor de carta y la línea en $0
    check(
      'order_items_comp_consistent',
      sql`(${t.compReason} is null and ${t.compNote} is null and ${t.compBy} is null and ${t.compAt} is null and ${t.compValue} is null)
        or (${t.compReason} in ('promo', 'partido', 'casa', 'otro') and ${t.compBy} is not null and ${t.compAt} is not null
            and ${t.compValue} >= 0 and ${t.lineTotal} = 0 and ${t.taxAmount} = 0
            and (${t.compReason} <> 'otro' or char_length(btrim(coalesce(${t.compNote}, ''))) >= 3))`
    )
  ]
)

export const orderItemModifiers = pgTable(
  'order_item_modifiers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderItemId: uuid('order_item_id').notNull(),
    modifierId: uuid('modifier_id').notNull(),
    groupId: uuid('group_id').notNull(),
    groupNameSnapshot: text('group_name_snapshot').notNull(),
    nameSnapshot: text('name_snapshot').notNull(),
    priceDeltaSnapshot: integer('price_delta_snapshot').notNull()
  },
  (t) => [
    index('order_item_modifiers_item_idx').on(t.tenantId, t.orderItemId),
    foreignKey({ columns: [t.tenantId, t.orderItemId], foreignColumns: [orderItems.tenantId, orderItems.id] }),
    foreignKey({ columns: [t.tenantId, t.modifierId], foreignColumns: [modifiers.tenantId, modifiers.id] }),
    foreignKey({ columns: [t.tenantId, t.groupId], foreignColumns: [modifierGroups.tenantId, modifierGroups.id] })
  ]
)

/** Feed de tiempo real y auditoría. seq es monotónico por tenant y sin huecos. */
export const orderEvents = pgTable(
  'order_events',
  {
    tenantId: tenantId().references(() => tenants.id),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    orderId: uuid('order_id'),
    type: text('type').notNull(),
    channels: text('channels').array().notNull(),
    /** Solo IDs y estados: nunca datos personales */
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    actorId: uuid('actor_id'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.seq] })]
)

export const cashSessions = pgTable(
  'cash_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    locationId: uuid('location_id').notNull(),
    openedBy: uuid('opened_by').notNull(),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    openingFloat: integer('opening_float').notNull(),
    closedBy: uuid('closed_by'),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    countedCash: integer('counted_cash'),
    expectedCash: integer('expected_cash'),
    difference: integer('difference'),
    notes: text('notes')
  },
  (t) => [
    unique('cash_sessions_tenant_id_uq').on(t.tenantId, t.id),
    // Un solo turno abierto por sede
    uniqueIndex('cash_sessions_one_open_uq').on(t.tenantId, t.locationId).where(sql`closed_at is null`),
    foreignKey({ columns: [t.tenantId, t.locationId], foreignColumns: [locations.tenantId, locations.id] }),
    foreignKey({ columns: [t.tenantId, t.openedBy], foreignColumns: [users.tenantId, users.id] }),
    foreignKey({ columns: [t.tenantId, t.closedBy], foreignColumns: [users.tenantId, users.id] }),
    check('cash_sessions_opening_float_non_negative', sql`${t.openingFloat} >= 0`)
  ]
)

export const cashMovements = pgTable(
  'cash_movements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    cashSessionId: uuid('cash_session_id').notNull(),
    type: cashMovementTypeEnum('type').notNull(),
    amount: integer('amount').notNull(),
    reason: text('reason').notNull(),
    actorId: uuid('actor_id').notNull(),
    createdAt: createdAt()
  },
  (t) => [
    foreignKey({ columns: [t.tenantId, t.cashSessionId], foreignColumns: [cashSessions.tenantId, cashSessions.id] }),
    foreignKey({ columns: [t.tenantId, t.actorId], foreignColumns: [users.tenantId, users.id] }),
    check('cash_movements_amount_positive', sql`${t.amount} > 0`)
  ]
)

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderId: uuid('order_id').notNull(),
    cashSessionId: uuid('cash_session_id').notNull(),
    /** Agrupa los medios de pago de un mismo cobro (una "parte" de la cuenta) */
    chargeId: uuid('charge_id').notNull(),
    splitKind: text('split_kind').notNull().default('full'),
    method: paymentMethodEnum('method').notNull(),
    /** Valor aplicado a la cuenta, sin propina */
    amount: integer('amount').notNull(),
    /** Propina voluntaria: fuera de la base del INC */
    tipAmount: integer('tip_amount').notNull().default(0),
    receivedAmount: integer('received_amount'),
    changeAmount: integer('change_amount').notNull().default(0),
    reference: text('reference'),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    voidedAt: timestamp('voided_at', { withTimezone: true }),
    voidReason: text('void_reason')
  },
  (t) => [
    unique('payments_tenant_id_uq').on(t.tenantId, t.id),
    index('payments_tenant_order_idx').on(t.tenantId, t.orderId),
    index('payments_tenant_created_idx').on(t.tenantId, t.createdAt),
    foreignKey({ columns: [t.tenantId, t.orderId], foreignColumns: [orders.tenantId, orders.id] }),
    foreignKey({ columns: [t.tenantId, t.cashSessionId], foreignColumns: [cashSessions.tenantId, cashSessions.id] }),
    foreignKey({ columns: [t.tenantId, t.createdBy], foreignColumns: [users.tenantId, users.id] }),
    check('payments_amount_positive', sql`${t.amount} > 0`),
    check('payments_tip_change_non_negative', sql`${t.tipAmount} >= 0 and ${t.changeAmount} >= 0`),
    check('payments_received_non_negative', sql`${t.receivedAmount} is null or ${t.receivedAmount} >= 0`)
  ]
)

export const paymentAllocations = pgTable(
  'payment_allocations',
  {
    tenantId: tenantId(),
    paymentId: uuid('payment_id').notNull(),
    orderItemId: uuid('order_item_id').notNull(),
    amount: integer('amount').notNull()
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.paymentId, t.orderItemId] }),
    foreignKey({ columns: [t.tenantId, t.paymentId], foreignColumns: [payments.tenantId, payments.id] }),
    foreignKey({ columns: [t.tenantId, t.orderItemId], foreignColumns: [orderItems.tenantId, orderItems.id] }),
    check('payment_allocations_amount_positive', sql`${t.amount} > 0`)
  ]
)

export const fiscalDocuments = pgTable(
  'fiscal_documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderId: uuid('order_id').notNull(),
    type: fiscalDocTypeEnum('type').notNull(),
    provider: text('provider').notNull(),
    providerDocId: text('provider_doc_id'),
    number: text('number').notNull(),
    cudeCufe: text('cude_cufe'),
    qrUrl: text('qr_url'),
    status: text('status').notNull(),
    payload: jsonb('payload').$type<PosDocumentPayload>().notNull(),
    error: text('error'),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('fiscal_documents_tenant_id_uq').on(t.tenantId, t.id),
    unique('fiscal_documents_tenant_number_uq').on(t.tenantId, t.number),
    // Un documento POS por orden
    uniqueIndex('fiscal_documents_one_per_order_uq').on(t.tenantId, t.orderId, t.type),
    foreignKey({ columns: [t.tenantId, t.orderId], foreignColumns: [orders.tenantId, orders.id] })
  ]
)

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    tenantId: tenantId().references(() => tenants.id),
    key: text('key').notNull(),
    scope: text('scope').notNull(),
    requestHash: text('request_hash').notNull(),
    statusCode: integer('status_code'),
    response: jsonb('response'),
    createdAt: createdAt()
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.key] })]
)

/** Tablas de tenant (todas): las recorren la migración RLS y los tests de aislamiento */
export const TENANT_TABLES = [
  'tenants',
  'counters',
  'locations',
  'users',
  'floors',
  'tables',
  'stations',
  'categories',
  'products',
  'modifier_groups',
  'modifiers',
  'product_modifier_groups',
  'quick_notes',
  'orders',
  'order_items',
  'order_item_modifiers',
  'order_events',
  'cash_sessions',
  'cash_movements',
  'payments',
  'payment_allocations',
  'fiscal_documents',
  'idempotency_keys',
  'login_throttle',
  'devices',
  'device_enroll_codes',
  'tenant_activations'
] as const

/**
 * Tablas de solo inserción para el rol de la app (migración 0005): lo emitido no
 * se reescribe ni se borra. El reinicio de demo pasa por app_reset_append_only().
 */
export const APPEND_ONLY_TABLES = ['fiscal_documents', 'payments', 'payment_allocations', 'order_events', 'cash_movements'] as const

/**
 * Enlaces de activación del primer admin (los emite el panel de proveedor). Solo se guarda el sha256
 * del token. `created_by` apunta a platform.users sin FK: son schemas distintos y la app no ve `platform`.
 */
export const tenantActivations = pgTable('tenant_activations', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: tenantId().references(() => tenants.id),
  tokenHash: text('token_hash').notNull().unique(),
  createdAt: createdAt(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdBy: uuid('created_by')
})

// ---------------------------------------------------------------- schema platform (panel de proveedor)
// Datos del negocio del proveedor, no de los restaurantes: sin RLS por tenant. Se aísla por grants:
// restaurante_app no tiene USAGE en el schema; solo restaurante_platform entra (migración 0012).

export const platform = pgSchema('platform')
const ts = (name: string) => timestamp(name, { withTimezone: true })

export const platformUsers = platform.table(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull().unique(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    totpSecretEnc: text('totp_secret_enc'),
    totpConfirmedAt: ts('totp_confirmed_at'),
    totpLastStep: bigint('totp_last_step', { mode: 'number' }),
    recoveryCodes: jsonb('recovery_codes').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    failedLogins: integer('failed_logins').notNull().default(0),
    lockedUntil: ts('locked_until'),
    active: boolean('active').notNull().default(true),
    createdAt: createdAt(),
    lastLoginAt: ts('last_login_at')
  },
  (t) => [check('platform_users_email_lower_chk', sql`${t.email} = lower(${t.email})`)]
)

export const platformSessions = platform.table(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => platformUsers.id),
    tokenHash: text('token_hash').notNull().unique(),
    mfaAt: ts('mfa_at'),
    createdAt: createdAt(),
    lastSeenAt: ts('last_seen_at').notNull(),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
    ip: text('ip'),
    uaHash: text('ua_hash')
  },
  (t) => [index('platform_sessions_user_idx').on(t.userId)]
)

/** Precios en COP con IVA, sin decimales. Cada cambio es una fila nueva con effective_from: el historial se conserva. */
export const platformPriceList = platform.table(
  'price_list',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    item: text('item').notNull(),
    amount: integer('amount').notNull(),
    effectiveFrom: date('effective_from').notNull(),
    createdAt: createdAt(),
    createdBy: uuid('created_by')
  },
  (t) => [
    unique('price_list_item_from_uq').on(t.item, t.effectiveFrom),
    check('price_list_item_chk', sql`${t.item} in ('base', 'qrOrdering', 'cashier', 'all', 'installation')`),
    check('price_list_amount_chk', sql`${t.amount} >= 0`)
  ]
)

export const platformAccounts = platform.table(
  'accounts',
  {
    tenantId: uuid('tenant_id').primaryKey().references(() => tenants.id),
    kind: text('kind').notNull().default('pago'),
    priceOverride: integer('price_override'),
    billingCycle: text('billing_cycle').notNull().default('monthly'),
    secondSite: boolean('second_site').notNull().default(false),
    installationFee: integer('installation_fee'),
    installationPaidAt: date('installation_paid_at'),
    cutDay: smallint('cut_day').notNull().default(5),
    /** Meses sin cobro contados desde la activación (fundador: 3, el resto: 2) */
    freeMonths: smallint('free_months').notNull().default(2),
    /** Primer corte que se cobra. null = el bar aún no se activa (o es demo): no genera cobros */
    billingStartsOn: date('billing_starts_on'),
    contactName: text('contact_name'),
    contactPhone: text('contact_phone'),
    notes: text('notes'),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow()
  },
  (t) => [
    check('accounts_kind_chk', sql`${t.kind} in ('pago', 'fundador', 'demo')`),
    check('accounts_price_override_chk', sql`${t.priceOverride} >= 0`),
    check('accounts_billing_cycle_chk', sql`${t.billingCycle} in ('monthly', 'annual')`),
    check('accounts_cut_day_chk', sql`${t.cutDay} between 1 and 28`),
    check('accounts_free_months_chk', sql`${t.freeMonths} between 0 and 12`)
  ]
)

export const platformCharges = platform.table(
  'charges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    /** Vencimiento congelado al generar el cobro (cambiar el día de corte no lo mueve) */
    dueDate: date('due_date'),
    amountExpected: integer('amount_expected').notNull(),
    amountPaid: integer('amount_paid'),
    paidAt: date('paid_at'),
    method: text('method'),
    reference: text('reference'),
    notes: text('notes'),
    createdAt: createdAt(),
    createdBy: uuid('created_by'),
    updatedAt: ts('updated_at').notNull().defaultNow()
  },
  (t) => [
    unique('charges_tenant_period_uq').on(t.tenantId, t.periodStart),
    check('charges_expected_chk', sql`${t.amountExpected} >= 0`),
    check('charges_paid_chk', sql`${t.amountPaid} >= 0`),
    check('charges_method_chk', sql`${t.method} in ('breb', 'transferencia', 'efectivo', 'otro')`)
  ]
)

export const platformAuditLog = platform.table(
  'audit_log',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    at: ts('at').notNull().defaultNow(),
    actorId: uuid('actor_id').references(() => platformUsers.id),
    /** Sin FK: el rastro sobrevive aunque el tenant cambie */
    tenantId: uuid('tenant_id'),
    action: text('action').notNull(),
    detail: jsonb('detail').$type<Record<string, unknown>>().notNull().default({})
  },
  (t) => [index('audit_log_tenant_at_idx').on(t.tenantId, t.at.desc()), index('audit_log_at_idx').on(t.at.desc())]
)
