import { and, eq, sql } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { closeDb, useDb, usePlatformDb } from '../server/db/client'
import { devices, locations, orderEvents, orderItems, orders, platformAuditLog, platformCharges, platformPriceList, stations, tenants } from '../server/db/schema'
import { withTenant } from '../server/db/tenant'
import { DomainError } from '../server/domain/errors'
import { assertSessionCurrent } from '../server/domain/session'
import { upsertAccount, type AccountPatch } from '../server/domain/platform/accounts'
import { ensureCharges, listCharges, listFreeBars, recordPayment } from '../server/domain/platform/charges'
import { listDevicesOverview, revokeDeviceOfTenant } from '../server/domain/platform/devices'
import { listTenants, tenantDetail } from '../server/domain/platform/overview'
import { addPrice } from '../server/domain/platform/prices'
import { chargeAmount, currentPrices, listMonthly, monthlyFor, planOf } from '../server/domain/platform/pricing'
import { inTenant } from '../server/domain/platform/scope'
import { setStatus } from '../server/domain/platform/status'
import { listTenantUsers, resetAdminPin, supportEnrollCode, supportRevokeDevice, supportUnlockUser } from '../server/domain/platform/support'
import { weeklyUsage } from '../server/domain/platform/usage'
import { billingStart } from '../shared/utils/pricing'
import { createTenant, enrollTestDevice, loginOn, setTestModules, type TestTenant } from './helpers'

const db = () => usePlatformDb()
const NOW = new Date('2027-03-10T15:00:00Z')
const MONTH = '2027-03'

afterAll(() => closeDb())

const expectDomain = async (p: Promise<unknown>, code: string) => {
  const err = await p.then(
    () => null,
    (e) => e
  )
  expect(err).toBeInstanceOf(DomainError)
  expect((err as DomainError).code).toBe(code)
}

/** Por defecto el cobro ya empezó (2027-01-05, antes de MONTH): los meses gratis se prueban en su describe */
async function tenantWithAccount(prefix: string, account: AccountPatch = { kind: 'pago' }) {
  const t = await createTenant(prefix)
  await upsertAccount(db(), t.id, { billingStartsOn: '2027-01-05', ...account }, null)
  return t
}
const chargesOf = (tenantId: string) => db().select().from(platformCharges).where(eq(platformCharges.tenantId, tenantId))

describe('pricing', () => {
  it('los 4 planes dan 99.000 / 128.000 / 138.000 / 149.000 con la lista vigente', async () => {
    const prices = await currentPrices(db(), NOW)
    const cases = [
      [{ cashier: false, qrOrdering: false }, 'comandas', 99_000],
      [{ cashier: false, qrOrdering: true }, 'comandas_qr', 128_000],
      [{ cashier: true, qrOrdering: false }, 'comandas_caja', 138_000],
      [{ cashier: true, qrOrdering: true }, 'todo', 149_000]
    ] as const
    for (const [modules, plan, amount] of cases) {
      expect(planOf(modules)).toBe(plan)
      expect(listMonthly(modules, prices)).toBe(amount)
    }
    expect(prices.installation).toBe(800_000)
  })

  it('el acuerdo gana sobre la lista, la segunda sede baja 20 % a la centena, el anual son 10 meses y demo no paga', async () => {
    const prices = await currentPrices(db(), NOW)
    const todo = { cashier: true, qrOrdering: true }
    const acc = { kind: 'fundador' as const, priceOverride: 150_000, secondSite: false }
    expect(monthlyFor(acc, todo, prices)).toBe(150_000)
    // El acuerdo ya es el precio final: la segunda sede no lo vuelve a descontar
    expect(monthlyFor({ ...acc, secondSite: true }, todo, prices)).toBe(150_000)
    expect(monthlyFor({ kind: 'pago', priceOverride: 133_350, secondSite: true }, todo, prices)).toBe(133_350)
    expect(monthlyFor({ kind: 'pago', priceOverride: null, secondSite: true }, todo, prices)).toBe(119_200)
    expect(monthlyFor({ kind: 'pago', priceOverride: null, secondSite: true }, { cashier: false, qrOrdering: true }, prices)).toBe(102_400)
    expect(chargeAmount({ billingCycle: 'annual' }, 150_000)).toBe(1_500_000)
    expect(chargeAmount({ billingCycle: 'monthly' }, 150_000)).toBe(150_000)
    expect(monthlyFor({ kind: 'demo', priceOverride: 150_000, secondSite: false }, todo, prices)).toBe(0)
  })

  it('un precio con vigencia futura no afecta hoy y las fechas pasadas se rechazan', async () => {
    const before = await currentPrices(db(), NOW)
    const future = '2099-06-01'
    try {
      await addPrice(db(), { item: 'base', amount: 999_000, effectiveFrom: future }, null, NOW)
      expect((await currentPrices(db(), NOW)).base).toBe(before.base)
      expect((await currentPrices(db(), new Date('2099-06-02T12:00:00Z'))).base).toBe(999_000)
      await expectDomain(addPrice(db(), { item: 'base', amount: 1, effectiveFrom: '2020-01-01' }, null, NOW), 'past_date')
    } finally {
      await db().delete(platformPriceList).where(eq(platformPriceList.effectiveFrom, future))
    }
  })
})

describe('cobros', () => {
  it('ensureCharges es idempotente, también en paralelo', async () => {
    const t = await tenantWithAccount('chg-idem')
    await Promise.all([ensureCharges(db(), MONTH, NOW), ensureCharges(db(), MONTH, NOW), ensureCharges(db(), MONTH, NOW)])
    await ensureCharges(db(), MONTH, NOW)
    const rows = await chargesOf(t.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ periodStart: '2027-03-01', periodEnd: '2027-03-31', amountExpected: 138_000 })
  })

  it('el monto queda congelado aunque luego cambien los módulos o el acuerdo', async () => {
    const t = await tenantWithAccount('chg-frozen')
    await ensureCharges(db(), MONTH, NOW)
    await setTestModules(t, { qrOrdering: true })
    await upsertAccount(db(), t.id, { priceOverride: 50_000 }, null)
    await ensureCharges(db(), MONTH, NOW)
    expect((await chargesOf(t.id))[0]!.amountExpected).toBe(138_000)
    // El mes siguiente sí toma el plan y el acuerdo nuevos
    await ensureCharges(db(), '2027-04', NOW)
    const rows = await chargesOf(t.id)
    expect(rows.map((r) => [r.periodStart, r.amountExpected]).sort()).toEqual([['2027-03-01', 138_000], ['2027-04-01', 50_000]])
  })

  it('el anual crea un solo cobro de 12 meses y no vuelve a crear en los meses cubiertos', async () => {
    const t = await tenantWithAccount('chg-annual', { kind: 'pago', billingCycle: 'annual' })
    await ensureCharges(db(), MONTH, NOW)
    await ensureCharges(db(), '2027-04', NOW)
    await ensureCharges(db(), '2028-02', NOW)
    const rows = await chargesOf(t.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ periodStart: '2027-03-01', periodEnd: '2028-02-29', amountExpected: 1_380_000 })
    expect((await listCharges(db(), '2027-09', NOW)).some((c) => c.tenant.id === t.id)).toBe(true)
    await ensureCharges(db(), '2028-03', NOW)
    expect(await chargesOf(t.id)).toHaveLength(2)
  })

  it('demo y suspendidos no generan cobros', async () => {
    const demo = await tenantWithAccount('chg-demo', { kind: 'demo' })
    const susp = await tenantWithAccount('chg-susp')
    await inTenant(susp.id, (ctx) => setStatus(ctx, { status: 'suspended', reason: 'Sin pago', actorId: null }))
    const bare = await createTenant('chg-bare') // sin cuenta
    await ensureCharges(db(), MONTH, NOW)
    for (const t of [demo, susp, bare]) expect(await chargesOf(t.id)).toHaveLength(0)
  })

  it('suggestPastDue solo pasado el día de corte, sin pago completo y con el bar activo', async () => {
    const t = await tenantWithAccount('chg-due', { kind: 'pago', cutDay: 5 })
    await ensureCharges(db(), MONTH, NOW)
    const find = async (now: Date) => (await listCharges(db(), MONTH, now)).find((c) => c.tenant.id === t.id)!
    const cutDay = await find(new Date('2027-03-05T20:00:00Z')) // 15:00 en Bogotá del día de corte
    expect(cutDay.dueDate).toBe('2027-03-05')
    expect(cutDay.suggestPastDue).toBe(false)
    const after = await find(new Date('2027-03-06T15:00:00Z'))
    expect(after.suggestPastDue).toBe(true)
    // Pago parcial sigue sugiriendo; completo, no. Y registrar el pago no cambia el estado del bar.
    await recordPayment(db(), after.id, { amountPaid: 100_000, paidAt: '2027-03-06', method: 'breb' }, null)
    expect((await find(new Date('2027-03-06T15:00:00Z'))).suggestPastDue).toBe(true)
    await recordPayment(db(), after.id, { amountPaid: 138_000, paidAt: '2027-03-06', method: 'transferencia', reference: 'ABC' }, null)
    const paid = await find(new Date('2027-03-06T15:00:00Z'))
    expect(paid).toMatchObject({ paid: true, suggestPastDue: false })
    const [row] = await db().select({ status: tenants.status }).from(tenants).where(eq(tenants.id, t.id))
    expect(row).toBeUndefined() // el rol de plataforma no ve tenants sin tenant fijado: el estado se lee por el agregado
    expect((await listTenants(db(), NOW)).find((x) => x.id === t.id)!.status).toBe('active')
    // Con el bar ya en «Debe» no se vuelve a sugerir
    const due2 = await tenantWithAccount('chg-due2')
    await ensureCharges(db(), MONTH, NOW)
    await inTenant(due2.id, (ctx) => setStatus(ctx, { status: 'past_due', reason: 'Mora', actorId: null }))
    const c2 = (await listCharges(db(), MONTH, new Date('2027-03-20T15:00:00Z'))).find((c) => c.tenant.id === due2.id)!
    expect(c2.suggestPastDue).toBe(false)
  })
})

describe('estado del bar', () => {
  it('cambia, emite settings.updated, audita y la app no puede hacerlo', async () => {
    const t = await createTenant('stat')
    let ctxRef: { events: { type: string }[] } | undefined
    await inTenant(t.id, async (ctx) => {
      ctxRef = ctx
      await setStatus(ctx, { status: 'past_due', reason: 'Va atrasado', actorId: null })
    })
    expect(ctxRef!.events.map((e) => e.type)).toEqual(['settings.updated'])
    const [ev] = await withTenant(t.id, ({ tx }) => tx.select().from(orderEvents).where(eq(orderEvents.type, 'settings.updated')).limit(50))
    expect(ev).toBeTruthy()
    const row = (await listTenants(db(), NOW)).find((x) => x.id === t.id)!
    expect(row).toMatchObject({ status: 'past_due', displayStatus: 'past_due' })
    const [a] = await db().select().from(platformAuditLog).where(and(eq(platformAuditLog.tenantId, t.id), eq(platformAuditLog.action, 'tenant.status_changed')))
    expect(a!.detail).toEqual({ from: 'active', to: 'past_due', reason: 'Va atrasado' })
    await expectDomain(inTenant(t.id, (ctx) => setStatus(ctx, { status: 'past_due', reason: 'Otra vez', actorId: null })), 'status_unchanged')
    await expect(withTenant(t.id, ({ tx }) => tx.update(tenants).set({ status: 'active' }).where(eq(tenants.id, t.id)), { db: useDb() })).rejects.toMatchObject({ cause: { code: '42501' } })
  })

  it('una cuenta demo se muestra como demo', async () => {
    const t = await tenantWithAccount('stat-demo', { kind: 'demo' })
    expect((await listTenants(db(), NOW)).find((x) => x.id === t.id)).toMatchObject({ displayStatus: 'demo', monthly: 0 })
    const detail = await tenantDetail(db(), t.slug, NOW)
    expect(detail.account?.kind).toBe('demo')
    await expectDomain(tenantDetail(db(), 'no-existe-zzz', NOW), 'not_found')
  })
})

describe('meses gratis', () => {
  const NOV = new Date('2026-11-05T15:00:00Z')

  it('cuenta sin activar (sin billing_starts_on) no genera cobros', async () => {
    const t = await createTenant('free-none')
    await upsertAccount(db(), t.id, { kind: 'pago' }, null)
    await ensureCharges(db(), '2027-06', NOW)
    expect(await chargesOf(t.id)).toHaveLength(0)
  })

  it('activada el 5 nov con 2 meses: nada en nov ni dic, sí en enero', async () => {
    const t = await createTenant('free-two')
    await upsertAccount(db(), t.id, { kind: 'pago', freeMonths: 2, billingStartsOn: billingStart('2026-11-05', 2, 5) }, null)
    await ensureCharges(db(), '2026-11', NOV)
    await ensureCharges(db(), '2026-12', NOV)
    expect(await chargesOf(t.id)).toHaveLength(0)
    expect((await listFreeBars(db(), '2026-12')).some((b) => b.slug === t.slug && b.billingStartsOn === '2027-01-05')).toBe(true)
    await ensureCharges(db(), '2027-01', NOW)
    const rows = await chargesOf(t.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ periodStart: '2027-01-01' })
    expect((await listFreeBars(db(), '2027-01')).some((b) => b.slug === t.slug)).toBe(false)
  })

  it('fundador con 3 meses: primer cobro en febrero', async () => {
    const t = await createTenant('free-three')
    await upsertAccount(db(), t.id, { kind: 'fundador', freeMonths: 3, billingStartsOn: billingStart('2026-11-05', 3, 5) }, null)
    await ensureCharges(db(), '2027-01', NOW)
    expect(await chargesOf(t.id)).toHaveLength(0)
    await ensureCharges(db(), '2027-02', NOW)
    expect(await chargesOf(t.id)).toHaveLength(1)
  })

  it('es idempotente y no toca los cobros que ya existían', async () => {
    const t = await tenantWithAccount('free-idem')
    await ensureCharges(db(), MONTH, NOW)
    const before = await chargesOf(t.id)
    // Mover el inicio al futuro no borra ni reescribe lo ya generado
    await upsertAccount(db(), t.id, { billingStartsOn: '2028-01-05' }, null)
    await Promise.all([ensureCharges(db(), MONTH, NOW), ensureCharges(db(), MONTH, NOW)])
    expect(await chargesOf(t.id)).toEqual(before)
    await ensureCharges(db(), '2027-04', NOW)
    expect(await chargesOf(t.id)).toHaveLength(1)
  })

  it('el ciclo anual empieza en el mes de billing_starts_on', async () => {
    const t = await createTenant('free-annual')
    await upsertAccount(db(), t.id, { kind: 'pago', billingCycle: 'annual', billingStartsOn: '2027-03-05' }, null)
    await ensureCharges(db(), '2027-02', NOW)
    expect(await chargesOf(t.id)).toHaveLength(0)
    await ensureCharges(db(), '2027-03', NOW)
    await ensureCharges(db(), '2027-04', NOW)
    const rows = await chargesOf(t.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ periodStart: '2027-03-01', periodEnd: '2028-02-29' })
  })

  it('el panel marca el periodo gratis y las cuentas demo nunca', async () => {
    const t = await createTenant('free-ui')
    await upsertAccount(db(), t.id, { kind: 'pago', billingStartsOn: '2027-05-05' }, null)
    expect((await listTenants(db(), NOW)).find((x) => x.id === t.id)).toMatchObject({ freePeriod: true, billingStartsOn: '2027-05-05', freeMonths: 2 })
    expect((await listTenants(db(), new Date('2027-05-05T15:00:00Z'))).find((x) => x.id === t.id)).toMatchObject({ freePeriod: false })
    const d = await createTenant('free-demo')
    await upsertAccount(db(), d.id, { kind: 'demo', billingStartsOn: '2027-05-05' }, null)
    expect((await listTenants(db(), NOW)).find((x) => x.id === d.id)).toMatchObject({ freePeriod: false })
  })

  it('la BD rechaza meses gratis fuera de 0 a 12', async () => {
    const t = await createTenant('free-chk')
    await expect(upsertAccount(db(), t.id, { freeMonths: 13 }, null)).rejects.toMatchObject({ cause: { code: '23514' } })
    await expect(upsertAccount(db(), t.id, { freeMonths: -1 }, null)).rejects.toMatchObject({ cause: { code: '23514' } })
    await expect(upsertAccount(db(), t.id, { freeMonths: 0 }, null)).resolves.toMatchObject({ freeMonths: 0 })
  })
})

describe('soporte', () => {
  it('resetAdminPin da 4 dígitos, revoca la sesión vieja, rechaza no-admins y no deja el PIN en la auditoría', async () => {
    const t = await createTenant('sup-pin')
    const dev = await enrollTestDevice(t.id)
    const { user, sessionId } = await loginOn(dev, { tenantId: t.id, userId: t.users.admin, pin: '1111' })
    const claims = { userId: user.id, role: user.role, sessionVersion: user.sessionVersion, frame: false, deviceId: dev.id, sid: sessionId, deviceHash: dev.hash }
    await withTenant(t.id, ({ tx }) => assertSessionCurrent(tx, claims))

    const { pin } = await inTenant(t.id, (ctx) => resetAdminPin(ctx, t.users.admin, null))
    expect(pin).toMatch(/^\d{4}$/)
    await expectDomain(withTenant(t.id, ({ tx }) => assertSessionCurrent(tx, claims)), 'session_revoked')
    // El PIN nuevo sirve para entrar
    await loginOn(dev, { tenantId: t.id, userId: t.users.admin, pin })

    await expectDomain(inTenant(t.id, (ctx) => resetAdminPin(ctx, t.users.mesera, null)), 'not_admin')
    const audits = await db().select().from(platformAuditLog).where(eq(platformAuditLog.tenantId, t.id))
    expect(audits.map((a) => a.action)).toContain('support.pin_reset')
    for (const a of audits) {
      expect(JSON.stringify(a.detail)).not.toMatch(/pin/i)
      expect(Object.values(a.detail).includes(pin)).toBe(false)
    }
  })

  it('desbloquea y lista usuarios con su estado de bloqueo', async () => {
    const t = await createTenant('sup-lock')
    const dev = await enrollTestDevice(t.id)
    for (let i = 0; i < 6; i++) await loginOn(dev, { tenantId: t.id, userId: t.users.mesera, pin: '0000', ip: `lock-${i}` }).catch(() => null)
    const list = await inTenant(t.id, (ctx) => listTenantUsers(ctx))
    expect(list.find((u) => u.id === t.users.mesera)).toMatchObject({ role: 'mesero', active: true })
    expect(list.find((u) => u.id === t.users.mesera)!.locked).toBe(true)
    expect(list.find((u) => u.id === t.users.admin)!.locked).toBe(false)
    await inTenant(t.id, (ctx) => supportUnlockUser(ctx, t.users.mesera, null))
    expect((await inTenant(t.id, (ctx) => listTenantUsers(ctx))).find((u) => u.id === t.users.mesera)!.locked).toBe(false)
  })

  it('código de equipo con el origen de la petición, sin el código en la auditoría', async () => {
    const t = await createTenant('sup-enroll')
    const r = await inTenant(t.id, (ctx) => supportEnrollCode(ctx, { name: 'Tablet barra', actorId: null }, 'https://panel.example.test'))
    expect(r.url).toMatch(/^https:\/\/panel\.example\.test\/autorizar\?code=\d{6}&tenant=/)
    const audits = await db().select().from(platformAuditLog).where(eq(platformAuditLog.tenantId, t.id))
    expect(JSON.stringify(audits.map((a) => a.detail))).not.toContain(r.code)
  })

  it('revocar un equipo ajeno por la ruta de devices falla; con su bar funciona', async () => {
    const a = await createTenant('sup-dev-a')
    const b = await createTenant('sup-dev-b')
    const devA = await enrollTestDevice(a.id)
    await enrollTestDevice(b.id)
    await expectDomain(revokeDeviceOfTenant(devA.id, b.slug, null, db()), 'device_tenant_mismatch')
    const [still] = await withTenant(a.id, ({ tx }) => tx.select().from(devices).where(eq(devices.id, devA.id)))
    expect(still!.revokedAt).toBeNull()
    await revokeDeviceOfTenant(devA.id, a.slug, null, db())
    const [gone] = await withTenant(a.id, ({ tx }) => tx.select().from(devices).where(eq(devices.id, devA.id)))
    expect(gone!.revokedAt).not.toBeNull()
    await expectDomain(inTenant(b.id, (ctx) => supportRevokeDevice(ctx, devA.id, null)), 'not_found')
    const list = await listDevicesOverview(db(), { tenant: a.slug })
    expect(list.every((d) => d.tenantSlug === a.slug)).toBe(true)
    expect(await listDevicesOverview(db(), { tenant: a.slug, stale: true })).toEqual([]) // revocado: no cuenta
  })
})

describe('revocar dos veces', () => {
  it('es idempotente: conserva el revokedAt y no deja un segundo rastro', async () => {
    const t = await createTenant('sup-rev2')
    const dev = await enrollTestDevice(t.id)
    const first = await inTenant(t.id, (ctx) => supportRevokeDevice(ctx, dev.id, null))
    const again = await inTenant(t.id, (ctx) => supportRevokeDevice(ctx, dev.id, null))
    expect(again.revokedAt).toEqual(first.revokedAt)
    const audits = await db().select().from(platformAuditLog).where(and(eq(platformAuditLog.tenantId, t.id), eq(platformAuditLog.action, 'support.device_revoked')))
    expect(audits).toHaveLength(1)
  })
})

describe('uso semanal', () => {
  const USAGE_NOW = new Date('2026-11-04T15:00:00Z') // miércoles 10:00 en Bogotá

  async function seedUsage(t: TestTenant) {
    const [loc] = await t.as('admin', ({ tx }) => tx.select().from(locations))
    const [st] = await t.as('admin', ({ tx }) => tx.select().from(stations))
    const productId = (await t.as('admin', ({ tx }) => tx.query.products.findFirst()))!.id
    let n = 9000
    const add = (o: { by: string; at: string; closed?: boolean; items: { total: number; status: 'sent' | 'void' | 'draft' }[] }) =>
      t.as('admin', async ({ tx }) => {
        const [order] = await tx
          .insert(orders)
          .values({
            tenantId: t.id, locationId: loc!.id, number: n++, channel: 'llevar', status: o.closed ? 'closed' : 'open',
            openedBy: o.by, openedAt: new Date(o.at), closedAt: o.closed ? new Date(o.at) : null
          })
          .returning()
        for (const it of o.items) {
          await tx.insert(orderItems).values({
            tenantId: t.id, orderId: order!.id, productId, nameSnapshot: 'x', unitPriceSnapshot: it.total, qty: 1, taxCodeSnapshot: 'INC8', taxRateBps: 800,
            lineTotal: it.total, taxAmount: 0, status: it.status, stationId: st!.id, createdBy: o.by, createdAt: new Date(o.at),
            ...(it.status === 'void' ? { voidedAt: new Date(o.at), voidedBy: o.by, voidReason: 'x' } : {}),
            ...(it.status === 'sent' ? { sentAt: new Date(o.at) } : {})
          })
        }
      })
    const { mesera, cajero } = t.users
    await add({ by: mesera, at: '2026-10-28T20:00:00Z', closed: true, items: [{ total: 10_000, status: 'sent' }, { total: 5_000, status: 'sent' }] })
    await add({ by: cajero, at: '2026-11-02T04:30:00Z', closed: true, items: [{ total: 1_000, status: 'sent' }] }) // dom 23:30 Bogotá
    await add({ by: cajero, at: '2026-11-03T20:00:00Z', closed: true, items: [{ total: 8_000, status: 'sent' }, { total: 3_000, status: 'void' }] })
    await add({ by: mesera, at: '2026-11-04T14:00:00Z', items: [{ total: 4_000, status: 'draft' }] })
    await add({ by: mesera, at: '2026-11-02T05:30:00Z', closed: true, items: [{ total: 2_000, status: 'sent' }] }) // lun 00:30 Bogotá
  }

  it('suma por semana de Bogotá (lunes a domingo), sin contaminar a otro bar', async () => {
    const t = await createTenant('use-a')
    const other = await createTenant('use-b')
    await seedUsage(t)
    await seedUsage(other)
    const dev = await enrollTestDevice(t.id)
    await withTenant(t.id, ({ tx }) => tx.update(devices).set({ lastSeenAt: new Date('2026-10-29T12:00:00Z') }).where(eq(devices.id, dev.id)))

    const weeks = await inTenant(t.id, (ctx) => weeklyUsage(ctx, 3, USAGE_NOW))
    expect(weeks.map((w) => w.weekStart)).toEqual(['2026-10-19', '2026-10-26', '2026-11-02'])
    expect(weeks[0]).toMatchObject({ orders: 0, items: 0, sales: 0, activeStaff: 0, devicesSeen: 0 })
    expect(weeks[1]).toMatchObject({ orders: 2, items: 3, sales: 16_000, activeStaff: 2, devicesSeen: 1 })
    expect(weeks[2]).toMatchObject({ orders: 3, items: 2, sales: 10_000, activeStaff: 2, devicesSeen: 0 })
    // El otro bar tiene lo suyo y no entró en la suma
    const o = await inTenant(other.id, (ctx) => weeklyUsage(ctx, 3, USAGE_NOW))
    expect(o[1]).toMatchObject({ orders: 2, sales: 16_000, devicesSeen: 0 })
  })

  it('una zona horaria maliciosa guardada en el bar no se ejecuta como SQL', async () => {
    const t = await createTenant('use-evil')
    await seedUsage(t)
    for (const evil of ["UTC'); drop table orders; --", "x' or 1=1 --", 'America/Bogota\\']) {
      await db().execute(sql`update tenants set settings = settings || jsonb_build_object('timezone', ${evil}::text) where id = ${t.id}`)
      await expect(inTenant(t.id, (ctx) => weeklyUsage(ctx, 3, USAGE_NOW))).resolves.toHaveLength(3) // zona inválida: cae a la de por defecto, nunca llega como SQL
    }
    // Las órdenes siguen ahí: la entrada se trató como dato, no como SQL
    const left = await t.as('admin', ({ tx }) => tx.select().from(orders))
    expect(left.length).toBeGreaterThan(0)
  })
})
