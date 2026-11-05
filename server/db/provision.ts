import { randomBytes, randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import type { FiscalConfig, Role, TenantSettings } from '../../shared/types'
import { counters, diningTables, floors, locations, stations, tenants, users } from './schema'
import { withTenant, type TenantCtx } from './tenant'

export interface ProvisionTable {
  label: string
  seats: number
  shape: 'round' | 'square' | 'rect'
  posX: number
  posY: number
}

export interface ProvisionInput {
  slug: string
  name: string
  nit: string
  taxRegime: string
  fiscalConfig: FiscalConfig
  settings: TenantSettings
  location: { name: string; address: string }
  users: { key: string; name: string; role: Role; pin: string }[]
  stations: { key: string; name: string; sort: number }[]
  floorName: string
  tables: ProvisionTable[]
  /** Id de cada fila: estable en la semilla (mismos enlaces entre reinicios), aleatorio en producción */
  id: (name: string) => string
  qrToken: (label: string) => string
}

/**
 * Esqueleto de un tenant: fila del tenant, local, usuarios con PIN, estaciones, piso y mesas.
 * Lo comparten la semilla de demo (`seedTenant`) y `pnpm tenant:create`; la carta y el historial
 * los pone cada quien. Corre dentro de la transacción del ctx.
 */
export async function provisionTenant(ctx: TenantCtx, input: ProvisionInput) {
  const { tx, tenantId } = ctx
  const { id } = input
  // Los módulos van a su columna; `settings` queda sin ellos (una sola fuente de verdad)
  const { modules, ...settings } = input.settings

  // Un tenant ya existente conserva su plan y su estado: la app no puede escribirlos (0012) y la semilla
  // no debe revertir lo que el proveedor cambió
  await tx
    .insert(tenants)
    .values({
      id: tenantId,
      slug: input.slug,
      name: input.name,
      nit: input.nit,
      taxRegime: input.taxRegime,
      fiscalProvider: 'simulated',
      fiscalConfig: input.fiscalConfig,
      settings,
      modules
    })
    .onConflictDoUpdate({
      target: tenants.id,
      set: { name: input.name, nit: input.nit, fiscalConfig: input.fiscalConfig, settings }
    })

  const locationId = id('location')
  await tx.insert(locations).values({ id: locationId, tenantId, name: input.location.name, address: input.location.address })

  const userIds: Record<string, string> = {}
  for (const u of input.users) {
    userIds[u.key] = id(`user:${u.key}`)
    await tx.insert(users).values({ id: userIds[u.key], tenantId, name: u.name, role: u.role, pinHash: await bcrypt.hash(u.pin, 10) })
  }

  const stationIds: Record<string, string> = {}
  for (const s of input.stations) {
    stationIds[s.key] = id(`station:${s.key}`)
    await tx.insert(stations).values({ id: stationIds[s.key], tenantId, locationId, name: s.name, sort: s.sort })
  }

  const floorId = id('floor:salon')
  await tx.insert(floors).values({ id: floorId, tenantId, locationId, name: input.floorName, sort: 1 })
  const tableRows = input.tables.map((t, i) => ({
    id: id(`table:${t.label}`),
    tenantId,
    floorId,
    label: t.label,
    seats: t.seats,
    shape: t.shape,
    posX: t.posX,
    posY: t.posY,
    sort: i + 1,
    qrToken: input.qrToken(t.label)
  }))
  await tx.insert(diningTables).values(tableRows)

  return { locationId, userIds, stationIds, floorId, tableRows }
}

export async function setCounters(ctx: TenantCtx, values: Record<string, number>) {
  for (const [name, value] of Object.entries(values)) {
    await ctx.tx
      .insert(counters)
      .values({ tenantId: ctx.tenantId, name, value })
      .onConflictDoUpdate({ target: [counters.tenantId, counters.name], set: { value } })
  }
}

/** Plano en rejilla de `count` mesas (coordenadas en %, como el de la demo) */
export function gridTables(count: number, cols = 4): ProvisionTable[] {
  return Array.from({ length: count }, (_, i) => ({
    label: String(i + 1),
    seats: 4,
    shape: 'square' as const,
    posX: 12 + (i % cols) * 24,
    posY: 15 + Math.floor(i / cols) * 30
  }))
}

export interface CreateTenantInput {
  slug: string
  name: string
  stations: 'barra' | 'cocina' | 'ambas'
  cashier: boolean
  qrOrdering: boolean
  publicMenu: boolean
  tables: number
  adminName: string
  adminPin: string
  /** Para pruebas: ids y tokens fijos */
  tenantId?: string
}

export const STATION_CHOICES = {
  barra: [{ key: 'barra', name: 'Barra', sort: 1 }],
  cocina: [{ key: 'cocina', name: 'Cocina', sort: 1 }],
  ambas: [
    { key: 'barra', name: 'Barra', sort: 1 },
    { key: 'cocina', name: 'Cocina', sort: 2 }
  ]
} as const

/** Ajustes iniciales de un restaurante nuevo: marca neutra (se edita en Admin › Marca) */
export function newTenantSettings(input: Pick<CreateTenantInput, 'name' | 'cashier' | 'qrOrdering' | 'publicMenu'>): TenantSettings {
  return {
    brand: { name: input.name, logoUrl: null, tagline: null, colors: { primary: '#18181B', secondary: '#3F3D39', accent: '#EEEBE3' } },
    tipsEnabled: input.cashier,
    modules: { cashier: input.cashier, qrOrdering: input.qrOrdering, publicMenu: input.publicMenu },
    qrOrderingOnlyOpenTable: false,
    kitchenThresholds: { warnMin: 6, lateMin: 12 },
    timezone: 'America/Bogota',
    payments: { brebKey: null, brebQrUrl: null }
  }
}

/** Resolución y NIT de relleno: el documento POS es simulado hasta que el cliente cargue los suyos */
export const PLACEHOLDER_FISCAL: FiscalConfig = {
  prefix: 'POS',
  resolutionNumber: 'pendiente',
  rangeFrom: 1,
  rangeTo: 500000,
  validFrom: '2026-01-01',
  validTo: '2027-12-31',
  softwareName: 'Restaurante POS',
  softwareMaker: 'pendiente',
  softwareMakerNit: '0'
}

export type NewTenantBase = Pick<CreateTenantInput, 'slug' | 'name' | 'stations' | 'cashier' | 'qrOrdering' | 'publicMenu' | 'tables'>

/** Lo común de toda alta real (CLI viejo y alta asistida del panel): ajustes, fiscal de relleno, estaciones, piso y mesas con QR aleatorio */
export function newTenantProvision(input: NewTenantBase, users: ProvisionInput['users']): ProvisionInput {
  return {
    slug: input.slug,
    name: input.name,
    nit: '000000000-0',
    taxRegime: 'responsable_inc',
    fiscalConfig: PLACEHOLDER_FISCAL,
    settings: newTenantSettings(input),
    location: { name: input.name, address: '' },
    users,
    stations: [...STATION_CHOICES[input.stations]],
    floorName: 'Salón',
    tables: gridTables(input.tables),
    id: () => randomUUID(),
    qrToken: () => randomBytes(16).toString('base64url')
  }
}

/** Alta de un restaurante real: sin productos (la carta se carga desde Admin). El llamador verifica que el slug no exista. */
export async function createTenant(input: CreateTenantInput) {
  const tenantId = input.tenantId ?? randomUUID()
  return withTenant(tenantId, async (ctx) => {
    const r = await provisionTenant(ctx, newTenantProvision(input, [{ key: 'admin', name: input.adminName, role: 'admin', pin: input.adminPin }]))
    await setCounters(ctx, { order_number: 0, fiscal_pos: 0 })
    return { tenantId, tables: r.tableRows.length }
  })
}
