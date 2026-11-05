import { sql } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { DomainError, notFound } from '../errors'
import { inTenant } from './scope'
import { supportRevokeDevice } from './support'

export const STALE_DAYS = 14

interface DeviceOverviewRow {
  id: string
  tenant_id: string
  tenant_slug: string
  tenant_name: string
  name: string
  created_at: Date
  last_seen_at: Date | null
  revoked_at: Date | null
}

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null)

/** Equipos de todos los bares, solo por la función de agregados (nunca tocando `devices` entre tenants) */
export async function listDevicesOverview(db: Db, opts: { tenant?: string; stale?: boolean } = {}, now = new Date()) {
  const rows = (await db.execute(sql`select * from platform_devices_overview()`)) as unknown as DeviceOverviewRow[]
  const cutoff = now.getTime() - STALE_DAYS * 86_400_000
  return rows
    .filter((r) => !opts.tenant || r.tenant_slug === opts.tenant)
    // «Sin ver hace más de 14 días»: un equipo ya revocado no cuenta, no hay nada que atender
    .filter((r) => !opts.stale || (!r.revoked_at && (!r.last_seen_at || new Date(r.last_seen_at).getTime() < cutoff)))
    .map((r) => ({
      id: r.id,
      tenantId: r.tenant_id,
      tenantSlug: r.tenant_slug,
      tenantName: r.tenant_name,
      name: r.name,
      createdAt: iso(r.created_at),
      lastSeenAt: iso(r.last_seen_at),
      revokedAt: iso(r.revoked_at)
    }))
}

/** Verifica con el agregado que el equipo es de ESE bar y revoca con el tenant fijado: un id ajeno no se toca por error */
export async function revokeDeviceOfTenant(deviceId: string, tenantSlug: string, actorId: string | null, db: Db) {
  const [dev] = (await listDevicesOverview(db)).filter((d) => d.id === deviceId)
  if (!dev) throw notFound('Dispositivo')
  if (dev.tenantSlug !== tenantSlug) {
    throw new DomainError(400, 'device_tenant_mismatch', 'Ese equipo no pertenece a ese restaurante')
  }
  return inTenant(dev.tenantId, (ctx) => supportRevokeDevice(ctx, deviceId, actorId))
}
