import { and, desc, eq, sql } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { closeDb, usePlatformDb } from '../server/db/client'
import { platformAuditLog, platformCharges, tenantActivations } from '../server/db/schema'
import { withTenant } from '../server/db/tenant'
import { sha256 } from '../server/domain/devices'
import { upsertAccount } from '../server/domain/platform/accounts'
import { ensureCharges, recordPayment } from '../server/domain/platform/charges'
import { createTenant } from './helpers'

const denied = { cause: { code: '42501' } }
const db = () => usePlatformDb()

afterAll(() => closeDb())

describe('rastro del panel: solo inserción (I1)', () => {
  it('restaurante_platform inserta y lee audit_log, pero no actualiza ni borra', async () => {
    const t = await createTenant('aud-ro')
    await db().insert(platformAuditLog).values({ actorId: null, tenantId: t.id, action: 'price.added', detail: { x: 1 } })
    const rows = await db().select().from(platformAuditLog).where(eq(platformAuditLog.tenantId, t.id))
    expect(rows).toHaveLength(1)
    await expect(db().execute(sql`update platform.audit_log set detail = '{}'::jsonb where tenant_id = ${t.id}`)).rejects.toMatchObject(denied)
    await expect(db().execute(sql`delete from platform.audit_log where tenant_id = ${t.id}`)).rejects.toMatchObject(denied)
    expect(await db().select().from(platformAuditLog).where(eq(platformAuditLog.tenantId, t.id))).toHaveLength(1)
  })
})

describe('tenant_activations: la app solo consume used_at (I3)', () => {
  const create = async (tenantId: string) => {
    const hash = sha256(`tok-${crypto.randomUUID()}`)
    await withTenant(tenantId, ({ tx }) => tx.insert(tenantActivations).values({ tenantId, tokenHash: hash, expiresAt: new Date(Date.now() + 3600_000) }), { db: db() })
    return hash
  }

  it('UPDATE de otras columnas falla por permiso; used_at sí se puede', async () => {
    const t = await createTenant('act-col')
    const hash = await create(t.id)
    for (const set of [`token_hash = 'otro'`, `expires_at = now() + interval '1 year'`, `revoked_at = now()`, `tenant_id = tenant_id`]) {
      await expect(withTenant(t.id, ({ tx }) => tx.execute(sql.raw(`update tenant_activations set ${set}`)))).rejects.toMatchObject(denied)
    }
    const r = await withTenant(t.id, ({ tx }) => tx.execute(sql`update tenant_activations set used_at = now() where token_hash = ${hash}`))
    expect(r.count).toBe(1)
  })
})

describe('rastro con valor anterior y nuevo (PV-H11, PV-H05)', () => {
  it('account.updated guarda from/to de los campos de cobro y solo el nombre de contacto y notas', async () => {
    const t = await createTenant('aud-acc')
    await upsertAccount(db(), t.id, { kind: 'pago', cutDay: 5, freeMonths: 2 }, null)
    await upsertAccount(db(), t.id, { priceOverride: 90_000, cutDay: 10, billingStartsOn: '2027-02-10', contactName: 'Persona X', notes: 'texto libre' }, null)
    const [a] = await db().select().from(platformAuditLog).where(and(eq(platformAuditLog.tenantId, t.id), eq(platformAuditLog.action, 'account.updated'))).orderBy(desc(platformAuditLog.id)).limit(1)
    const d = a!.detail as { fields: string[]; changes: Record<string, { from: unknown; to: unknown }> }
    expect(d.changes).toEqual({
      priceOverride: { from: null, to: 90_000 },
      cutDay: { from: 5, to: 10 },
      billingStartsOn: { from: null, to: '2027-02-10' }
    })
    expect(d.fields).toEqual(expect.arrayContaining(['contactName', 'notes']))
    expect(JSON.stringify(a!.detail)).not.toMatch(/Persona X|texto libre/)
  })

  it('charge.updated guarda el valor anterior de lo que cambió', async () => {
    const t = await createTenant('aud-chg')
    await upsertAccount(db(), t.id, { kind: 'pago', billingStartsOn: '2027-01-05' }, null)
    await ensureCharges(db(), '2027-03', new Date('2027-03-10T15:00:00Z'))
    const [ch] = await db().select().from(platformCharges).where(eq(platformCharges.tenantId, t.id))
    await recordPayment(db(), ch!.id, { amountPaid: 100_000, paidAt: '2027-03-06', method: 'breb' }, null)
    await recordPayment(db(), ch!.id, { amountPaid: 138_000, paidAt: '2027-03-07', method: 'breb', reference: 'ABC' }, null)
    const logs = await db().select().from(platformAuditLog).where(and(eq(platformAuditLog.tenantId, t.id), eq(platformAuditLog.action, 'charge.updated'))).orderBy(platformAuditLog.id)
    expect(logs).toHaveLength(2)
    expect((logs[0]!.detail as { changes: unknown }).changes).toEqual({
      amountPaid: { from: null, to: 100_000 },
      paidAt: { from: null, to: '2027-03-06' },
      method: { from: null, to: 'breb' }
    })
    expect((logs[1]!.detail as { changes: unknown }).changes).toEqual({
      amountPaid: { from: 100_000, to: 138_000 },
      paidAt: { from: '2027-03-06', to: '2027-03-07' },
      reference: { from: null, to: 'ABC' }
    })
  })
})
