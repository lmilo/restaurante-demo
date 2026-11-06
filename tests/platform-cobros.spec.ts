import { and, eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { closeDb, usePlatformDb } from '../server/db/client'
import { platformAuditLog, platformCharges, tenantActivations } from '../server/db/schema'
import { withTenant } from '../server/db/tenant'
import { sha256 } from '../server/domain/devices'
import { DomainError } from '../server/domain/errors'
import { upsertAccount, type AccountPatch } from '../server/domain/platform/accounts'
import { ensureCharges, generableMonths, generateCharges, listCharges, previewCharges } from '../server/domain/platform/charges'
import { listTenants } from '../server/domain/platform/overview'
import { billingStart } from '../shared/utils/pricing'
import { createTenant } from './helpers'

const db = () => usePlatformDb()
const NOW = new Date('2031-06-10T15:00:00Z')
// Fechas propias de este archivo: los demás tests de plataforma generan cobros de 2027-2028 para todos los bares
// de la misma BD; con cobro desde 2031 no tocan los de aquí
const MONTH = '2031-06'

afterAll(() => closeDb())

const expectDomain = async (p: Promise<unknown>, code: string) => {
  const err = await p.then(
    () => null,
    (e) => e
  )
  expect(err).toBeInstanceOf(DomainError)
  expect((err as DomainError).code).toBe(code)
}

async function tenantWithAccount(prefix: string, account: AccountPatch = {}) {
  const t = await createTenant(prefix)
  await upsertAccount(db(), t.id, { kind: 'pago', billingStartsOn: '2031-01-05', ...account }, null)
  return t
}
const chargesOf = (tenantId: string) => db().select().from(platformCharges).where(eq(platformCharges.tenantId, tenantId))
const planned = async (tenantId: string, month = MONTH) => (await previewCharges(db(), month, NOW)).find((p) => p.tenant.id === tenantId)
const accountOf = async (tenantId: string, patch: AccountPatch) => upsertAccount(db(), tenantId, patch, null)
const activate = (tenantId: string, usedAt: Date) =>
  withTenant(tenantId, ({ tx }) => tx.insert(tenantActivations).values({ tenantId, tokenHash: sha256(`tok-${crypto.randomUUID()}`), expiresAt: new Date(usedAt.getTime() + 3600_000), usedAt }), { db: db() })

describe('generar cobros (PV-H03, PV-H18)', () => {
  it('ver el mes no escribe: la vista previa calcula lo que se cobraría', async () => {
    const t = await tenantWithAccount('gen-prev')
    const p = await planned(t.id)
    expect(p).toMatchObject({ periodStart: '2031-06-01', dueDate: '2031-06-05' })
    expect(p!.amountExpected).toBeGreaterThan(0)
    await listCharges(db(), MONTH, NOW)
    await previewCharges(db(), '2031-07', NOW)
    expect(await chargesOf(t.id)).toHaveLength(0)
  })

  it('generar crea y congela, es idempotente y deja rastro con mes y conteo', async () => {
    const t = await tenantWithAccount('gen-post')
    const shown = (await planned(t.id))!.amountExpected
    const first = await generateCharges(db(), MONTH, null, NOW, { tenantId: t.id })
    expect(first.created).toBe(1)
    const rows = await chargesOf(t.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.amountExpected).toBe(shown) // lo que se vio es lo que se congela
    expect(await planned(t.id)).toBeUndefined() // ya generado: sale de «por generar»
    const again = await generateCharges(db(), MONTH, null, NOW, { tenantId: t.id })
    expect(again.created).toBe(0)
    expect(await chargesOf(t.id)).toHaveLength(1)
    const logs = await db().select().from(platformAuditLog).where(and(eq(platformAuditLog.tenantId, t.id), eq(platformAuditLog.action, 'charges.generated')))
    expect(logs).toHaveLength(1) // la segunda llamada no creó nada: no hay rastro nuevo
    expect(logs[0]!.detail).toEqual({ month: MONTH, created: 1 })
  })

  it('solo el mes actual o el anterior (Bogotá); otro mes es 400 y no escribe', async () => {
    const t = await tenantWithAccount('gen-range')
    for (const m of ['2031-08', '2031-01', '2032-06']) await expectDomain(generateCharges(db(), m, null, NOW, { tenantId: t.id }), 'month_not_generable')
    expect(await chargesOf(t.id)).toHaveLength(0)
    await generateCharges(db(), '2031-05', null, NOW, { tenantId: t.id }) // el anterior sí
    expect(await chargesOf(t.id)).toHaveLength(1)
  })

  it('los meses generables salen de la fecha de Bogotá, también en el cambio de año', () => {
    expect(generableMonths(NOW)).toEqual(['2031-05', '2031-06'])
    expect(generableMonths(new Date('2027-01-10T15:00:00Z'))).toEqual(['2026-12', '2027-01'])
    // 2027-02-01 03:00Z todavía es 31 de enero a las 22:00 en Bogotá
    expect(generableMonths(new Date('2027-02-01T03:00:00Z'))).toEqual(['2026-12', '2027-01'])
  })
})

describe('meses gratis y cobra desde (UI2-N1, PV-H14)', () => {
  it('cambiar los meses gratis de un bar activado recalcula «cobra desde» desde la activación', async () => {
    const t = await tenantWithAccount('free-recalc', { freeMonths: 2, billingStartsOn: '2031-06-05' })
    await activate(t.id, new Date('2027-01-10T15:00:00Z'))
    const row = await accountOf(t.id, { freeMonths: 3 })
    expect(row.billingStartsOn).toBe(billingStart('2027-01-10', 3, 5))
    expect(row.billingStartsOn).toBe('2027-05-05')
    // Con el corte nuevo en el mismo parche, el cálculo usa ese corte
    expect((await accountOf(t.id, { freeMonths: 1, cutDay: 20 })).billingStartsOn).toBe('2027-02-20')
    // Reenviar el mismo valor no pisa una fecha editada a mano
    await accountOf(t.id, { billingStartsOn: '2027-08-20' })
    expect((await accountOf(t.id, { freeMonths: 1, notes: 'x' })).billingStartsOn).toBe('2027-08-20')
  })

  it('si el parche trae «cobra desde», manda esa fecha; editarla a mano después también', async () => {
    const t = await tenantWithAccount('free-explicit', { freeMonths: 2, billingStartsOn: '2031-06-05' })
    await activate(t.id, new Date('2027-01-10T15:00:00Z'))
    expect((await accountOf(t.id, { freeMonths: 4, billingStartsOn: '2027-09-05' })).billingStartsOn).toBe('2027-09-05')
    expect((await accountOf(t.id, { billingStartsOn: '2027-10-05' })).billingStartsOn).toBe('2027-10-05')
  })

  it('un bar sin activar conserva su fecha en null al cambiar los meses gratis', async () => {
    const t = await createTenant('free-pending')
    await accountOf(t.id, { kind: 'pago', freeMonths: 2 })
    expect((await accountOf(t.id, { freeMonths: 5 })).billingStartsOn).toBeNull()
  })

  it('null para un bar activado se rechaza (400); para uno sin activar es un no-op', async () => {
    const t = await tenantWithAccount('free-null')
    await expectDomain(accountOf(t.id, { billingStartsOn: null }), 'billing_start_required')
    expect((await accountOf(t.id, { notes: 'sigue igual' })).billingStartsOn).toBe('2031-01-05')
    const pending = await createTenant('free-null-p')
    await accountOf(pending.id, { kind: 'pago' })
    expect((await accountOf(pending.id, { billingStartsOn: null })).billingStartsOn).toBeNull()
  })
})

describe('corte y precio 0 (PV-H13, PV-H17)', () => {
  it('cambiar el día de corte no mueve el vencimiento de los cobros ya generados', async () => {
    const t = await tenantWithAccount('cut-frozen', { cutDay: 5 })
    await generateCharges(db(), MONTH, null, NOW, { tenantId: t.id })
    const before = (await listCharges(db(), MONTH, NOW)).find((c) => c.tenant.id === t.id)!
    expect(before.dueDate).toBe('2031-06-05')
    await accountOf(t.id, { cutDay: 20 })
    const after = (await listCharges(db(), MONTH, NOW)).find((c) => c.tenant.id === t.id)!
    expect(after.dueDate).toBe('2031-06-05')
    expect((await chargesOf(t.id))[0]!.dueDate).toBe('2031-06-05')
    // Lo que se genere desde ahora usa el corte nuevo
    expect((await planned(t.id, '2031-07'))!.dueDate).toBe('2031-07-20')
  })

  it('un cobro heredado sin fecha congelada cae al corte vigente', async () => {
    const t = await tenantWithAccount('cut-legacy', { cutDay: 7 })
    await db().insert(platformCharges).values({ tenantId: t.id, periodStart: '2031-06-01', periodEnd: '2031-06-30', amountExpected: 50_000 })
    expect((await listCharges(db(), MONTH, NOW)).find((c) => c.tenant.id === t.id)!.dueDate).toBe('2031-06-07')
  })

  it('precio pactado 0: no se genera cobro de $0 ni se sugiere Debe', async () => {
    const t = await tenantWithAccount('price-zero', { priceOverride: 0 })
    expect(await planned(t.id)).toBeUndefined()
    await ensureCharges(db(), MONTH, NOW, t.id)
    await generateCharges(db(), MONTH, null, NOW, { tenantId: t.id })
    expect(await chargesOf(t.id)).toHaveLength(0)
  })

  it('un cobro de $0 que ya existía cuenta como pagado y no sugiere Debe', async () => {
    const t = await tenantWithAccount('price-zero-old', { priceOverride: 0 })
    await db().insert(platformCharges).values({ tenantId: t.id, periodStart: '2031-06-01', periodEnd: '2031-06-30', amountExpected: 0 })
    const late = new Date('2031-06-25T15:00:00Z')
    const c = (await listCharges(db(), MONTH, late)).find((x) => x.tenant.id === t.id)!
    expect(c).toMatchObject({ paid: true, suggestPastDue: false })
  })
})

describe('aviso de fundador (PV-H19)', () => {
  it('el listado del panel trae tipo y nombre del fundador, sin filas de negocio', async () => {
    const t = await tenantWithAccount('founder-warn', { kind: 'fundador' })
    const row = (await listTenants(db(), NOW)).find((x) => x.id === t.id)!
    expect(row.kind).toBe('fundador')
    expect(row.name).toEqual(expect.any(String))
    expect(Object.keys(row)).not.toEqual(expect.arrayContaining(['orders', 'users']))
  })
})
