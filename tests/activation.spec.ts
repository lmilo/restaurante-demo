import { randomBytes } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { closeDb, usePlatformDb } from '../server/db/client'
import { devices, platformAccounts, platformAuditLog, tenantActivations, users } from '../server/db/schema'
import { withTenant } from '../server/db/tenant'
import { consumeActivation, peekActivation } from '../server/domain/activation'
import { resolveTenantId } from '../server/domain/auth'
import { DomainError } from '../server/domain/errors'
import { createTenantAssisted, regenerateActivation, sha256Hex, slugAvailability, type AssistedTenantInput } from '../server/domain/platform/onboarding'
import { tenantOverviewRows } from '../server/domain/platform/overview'
import { inTenant } from '../server/domain/platform/scope'
import { assertSessionCurrent } from '../server/domain/session'
import { sha256 } from '../server/domain/devices'
import { upsertAccount } from '../server/domain/platform/accounts'
import { billingStart } from '../shared/utils/pricing'

const db = () => usePlatformDb()
const ORIGIN = 'https://panel.otraronda.test'

afterAll(() => closeDb())

const expectDomain = async (p: Promise<unknown>, status: number, code: string) => {
  const err = await p.then(
    () => null,
    (e) => e
  )
  expect(err).toBeInstanceOf(DomainError)
  expect((err as DomainError).statusCode).toBe(status)
  expect((err as DomainError).code).toBe(code)
}

const newSlug = () => `act-${randomBytes(4).toString('hex')}`
const input = (slug = newSlug()): AssistedTenantInput => ({
  slug,
  name: 'Bar Activación',
  stations: 'ambas',
  tables: 6,
  modules: { cashier: false, qrOrdering: true, publicMenu: true },
  account: { kind: 'fundador', priceOverride: 100000, cutDay: 10, contactName: 'Contacto Ficticio', contactPhone: '3000000000' }
})
const tokenOf = (url: string) => url.slice(url.lastIndexOf('/') + 1)
const owner = { ownerName: 'Dueña Ficticia', pin: '4821', deviceName: 'Tablet de la barra' }
const activationsOf = (tenantId: string) => withTenant(tenantId, ({ tx }) => tx.select().from(tenantActivations), { db: db() })
const overview = async (tenantId: string) => (await tenantOverviewRows(db())).find((r) => r.id === tenantId)!

async function created(slug?: string) {
  const r = await createTenantAssisted(input(slug), null, ORIGIN)
  return { ...r, token: tokenOf(r.activationUrl) }
}

describe('alta asistida', () => {
  it('crea el bar sin usuarios, con estaciones, mesas con QR, cuenta y activación pendiente', async () => {
    const r = await created()
    expect(r.activationUrl).toMatch(new RegExp(`^${ORIGIN}/activar/[A-Za-z0-9_-]{43}$`))
    expect(new Date(r.expiresAt).getTime() - Date.now()).toBeGreaterThan(47.9 * 3600_000)
    expect(await resolveTenantId(r.slug, db())).toBe(r.tenantId)
    await withTenant(
      r.tenantId,
      async ({ tx }) => {
        expect(await tx.select().from(users)).toHaveLength(0)
        const mesas = await tx.execute<{ qr_token: string }>(sql`select qr_token from tables`)
        expect(new Set(mesas.map((m) => m.qr_token)).size).toBe(6)
        expect(await tx.execute(sql`select 1 from stations`)).toHaveLength(2)
      },
      { db: db() }
    )
    const [acc] = await db().select().from(platformAccounts).where(eq(platformAccounts.tenantId, r.tenantId))
    expect(acc).toMatchObject({ kind: 'fundador', priceOverride: 100000, cutDay: 10 })
    expect(await overview(r.tenantId)).toMatchObject({ activation_pending: true, has_admin: false })
  })

  it('el token no se guarda: en BD solo va su sha256', async () => {
    const r = await created()
    const rows = await activationsOf(r.tenantId)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.tokenHash).toBe(sha256Hex(r.token))
    expect(rows[0]!.tokenHash).not.toContain(r.token)
  })

  it('slug repetido: 409 slug_taken y el bar original queda intacto (una cuenta, una activación)', async () => {
    const first = await created()
    await expectDomain(createTenantAssisted(input(first.slug), null, ORIGIN), 409, 'slug_taken')
    expect(await resolveTenantId(first.slug, db())).toBe(first.tenantId)
    expect(await db().select().from(platformAccounts).where(eq(platformAccounts.tenantId, first.tenantId))).toHaveLength(1)
    expect(await activationsOf(first.tenantId)).toHaveLength(1)
  })

  it('dos altas simultáneas con el mismo slug: una gana y la otra recibe 409', async () => {
    const slug = newSlug()
    const results = await Promise.allSettled([createTenantAssisted(input(slug), null, ORIGIN), createTenantAssisted(input(slug), null, ORIGIN)])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect((failed.reason as DomainError).code).toBe('slug_taken')
    expect(await resolveTenantId(slug, db())).not.toBeNull()
  })

  it('slugAvailability sugiere slug-2 cuando está tomado', async () => {
    const r = await created()
    expect(await slugAvailability(newSlug())).toEqual({ available: true })
    expect(await slugAvailability(r.slug)).toEqual({ available: false, suggestion: `${r.slug}-2` })
  })

  it('rechaza datos inválidos (slug, mesas, estaciones)', async () => {
    await expect(createTenantAssisted({ ...input(), slug: 'Mal Slug' }, null, ORIGIN)).rejects.toThrow()
    await expect(createTenantAssisted({ ...input(), tables: 0 }, null, ORIGIN)).rejects.toThrow()
    await expect(createTenantAssisted({ ...input(), tables: 201 }, null, ORIGIN)).rejects.toThrow()
    await expect(createTenantAssisted({ ...input(), stations: 'parrilla' as 'barra' }, null, ORIGIN)).rejects.toThrow()
  })
})

describe('activación y meses gratis', () => {
  const accountOf = async (tenantId: string) => (await db().select().from(platformAccounts).where(eq(platformAccounts.tenantId, tenantId)))[0]!

  it('el alta deja billing_starts_on en NULL y free_months según el tipo', async () => {
    const f = await created()
    expect(await accountOf(f.tenantId)).toMatchObject({ freeMonths: 3, billingStartsOn: null })
    const p = await createTenantAssisted({ ...input(), account: { kind: 'pago' } }, null, ORIGIN)
    expect(await accountOf(p.tenantId)).toMatchObject({ freeMonths: 2, billingStartsOn: null })
    const x = await createTenantAssisted({ ...input(), account: { kind: 'pago', freeMonths: 5 } }, null, ORIGIN)
    expect(await accountOf(x.tenantId)).toMatchObject({ freeMonths: 5 })
  })

  it('canjear el enlace fija billing_starts_on: hoy (Bogotá) + meses gratis, al corte de la cuenta', async () => {
    const r = await created() // fundador, 3 meses, corte 10
    const before = new Date()
    await consumeActivation(r.token, owner)
    expect((await accountOf(r.tenantId)).billingStartsOn).toBe(billingStart(before, 3, 10))
    const p = await createTenantAssisted({ ...input(), account: { kind: 'pago', cutDay: 5 } }, null, ORIGIN)
    await consumeActivation(tokenOf(p.activationUrl), owner)
    expect((await accountOf(p.tenantId)).billingStartsOn).toBe(billingStart(before, 2, 5))
  })

  it('una fecha pactada antes de activar se respeta', async () => {
    const r = await created()
    await upsertAccount(db(), r.tenantId, { billingStartsOn: '2031-07-05' }, null)
    await consumeActivation(r.token, owner)
    expect((await accountOf(r.tenantId)).billingStartsOn).toBe('2031-07-05')
  })

  it('un canje fallido no deja fecha', async () => {
    const r = await created()
    await expectDomain(consumeActivation(r.token, owner, { now: new Date(Date.now() + 49 * 3600_000) }), 410, 'activation_invalid')
    expect((await accountOf(r.tenantId)).billingStartsOn).toBeNull()
  })
})

describe('activación', () => {
  it('peek devuelve el bar y el vencimiento; un token desconocido o malformado es 410', async () => {
    const r = await created()
    expect(await peekActivation(r.token)).toMatchObject({ slug: r.slug, tenantName: 'Bar Activación', expiresAt: r.expiresAt })
    await expectDomain(peekActivation(randomBytes(32).toString('base64url')), 410, 'activation_invalid')
    await expectDomain(peekActivation('corto'), 410, 'activation_invalid')
  })

  it('consumir crea admin y aparato, marca usado, y la sesión emitida pasa assertSessionCurrent', async () => {
    const r = await created()
    const c = await consumeActivation(r.token, owner)
    expect(c.user).toMatchObject({ name: owner.ownerName, role: 'admin', tenantId: r.tenantId })
    expect(c.device.name).toBe(owner.deviceName)
    const [act] = await activationsOf(r.tenantId)
    expect(act!.usedAt).not.toBeNull()
    expect(await overview(r.tenantId)).toMatchObject({ activation_pending: false, has_admin: true })
    // El aparato guarda el sha256 del token, nunca el token
    await withTenant(
      r.tenantId,
      async ({ tx }) => {
        const [d] = await tx.select().from(devices).where(eq(devices.id, c.device.id))
        expect(d!.tokenHash).toBe(sha256(c.deviceToken))
        expect(d!.sessionId).toBe(c.sid)
        await assertSessionCurrent(tx, { userId: c.user.id, role: 'admin', sessionVersion: c.sessionVersion, frame: false, deviceId: c.device.id, sid: c.sid, deviceHash: sha256(c.deviceToken) })
      },
      { db: db() }
    )
    await expectDomain(peekActivation(r.token), 410, 'activation_invalid')
  })

  it('un segundo consumo da 410', async () => {
    const r = await created()
    await consumeActivation(r.token, owner)
    await expectDomain(consumeActivation(r.token, owner), 410, 'activation_invalid')
  })

  it('vencido: 410 y no crea nada', async () => {
    const r = await created()
    await expectDomain(consumeActivation(r.token, owner, { now: new Date(Date.now() + 49 * 3600_000) }), 410, 'activation_invalid')
    await withTenant(r.tenantId, ({ tx }) => tx.update(tenantActivations).set({ expiresAt: new Date(Date.now() - 1000) }), { db: db() })
    await expectDomain(consumeActivation(r.token, owner), 410, 'activation_invalid')
    expect(await overview(r.tenantId)).toMatchObject({ has_admin: false, activation_pending: false })
  })

  it('regenerar invalida el enlace anterior y el nuevo funciona', async () => {
    const r = await created()
    const again = await inTenant(r.tenantId, (ctx) => regenerateActivation(ctx, null, ORIGIN))
    const fresh = tokenOf(again.activationUrl)
    expect(fresh).not.toBe(r.token)
    await expectDomain(consumeActivation(r.token, owner), 410, 'activation_invalid')
    await expect(consumeActivation(fresh, owner)).resolves.toMatchObject({ slug: r.slug })
  })

  it('regenerar con admin ya creado: 409 already_activated', async () => {
    const r = await created()
    await consumeActivation(r.token, owner)
    await expectDomain(inTenant(r.tenantId, (ctx) => regenerateActivation(ctx, null, ORIGIN)), 409, 'already_activated')
  })

  it('carrera: dos canjes a la vez con el mismo token, uno gana y queda un solo admin', async () => {
    const r = await created()
    const results = await Promise.allSettled([consumeActivation(r.token, owner), consumeActivation(r.token, { ...owner, ownerName: 'Otra Persona' })])
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
    const lost = results.find((x) => x.status === 'rejected') as PromiseRejectedResult
    expect((lost.reason as DomainError).statusCode).toBe(410)
    await withTenant(
      r.tenantId,
      async ({ tx }) => {
        expect(await tx.select().from(users)).toHaveLength(1)
        expect(await tx.select().from(devices)).toHaveLength(1)
      },
      { db: db() }
    )
  })

  it('ni el rastro de auditoría ni la activación guardan el token ni el PIN', async () => {
    const r = await created()
    await inTenant(r.tenantId, (ctx) => regenerateActivation(ctx, null, ORIGIN))
    const rows = await db().select().from(platformAuditLog).where(eq(platformAuditLog.tenantId, r.tenantId))
    expect(rows.map((a) => a.action).sort()).toEqual(['tenant.activation_regenerated', 'tenant.created'])
    const dump = JSON.stringify(rows)
    expect(dump).not.toContain(r.token)
    expect(dump).not.toContain(owner.pin)
    expect(dump).not.toMatch(/activar|token/i)
  })
})
