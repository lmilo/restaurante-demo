import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, useDb, usePlatformDb } from '../server/db/client'
import { APPEND_ONLY_TABLES, platformAccounts, TENANT_TABLES, tenantActivations } from '../server/db/schema'
import { withTenant } from '../server/db/tenant'
import { addMovement, chargeOrder, openSession } from '../server/domain/cashier'
import { resolveQr } from '../server/domain/auth'
import { withIdempotency } from '../server/domain/idempotency'
import { addItems, createOrder, sendOrder } from '../server/domain/orders'
import { createTenant, enrollTestDevice, loginOn, type TestTenant } from './helpers'

/** Llena todas las tablas del tenant con un flujo real: orden, envío, cobro dividido y documento POS */
async function populate(t: TestTenant) {
  await t.as('cajero', (ctx) => openSession(ctx, 100000))
  await t.as('cajero', (ctx) => addMovement(ctx, { type: 'in', amount: 5000, reason: 'sencillo' }))
  const order = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: t.table('1'), guests: 2 }))
  await t.as('mesera', (ctx) =>
    withIdempotency(ctx, 'k-1', 'send', {}, async () => {
      await addItems(ctx, order.id, [
        { productId: t.product('PIC-CHO'), qty: 1, seat: 1, modifierIds: [t.modifier('chorizo', 0)] },
        { productId: t.product('JUG-LIM'), qty: 1, seat: 2 }
      ])
      return sendOrder(ctx, order.id)
    })
  )
  await t.as('cajero', (ctx) => chargeOrder(ctx, order.id, { split: { kind: 'seat', seat: 1 }, tenders: [{ method: 'efectivo', amount: 19000 }] }))
  const res = await t.as('cajero', (ctx) => chargeOrder(ctx, order.id, { split: { kind: 'full' }, tenders: [{ method: 'nequi', amount: 8000, reference: 'REF-0001' }] }))
  expect(res.closed).toBe(true)
  // Un aparato autorizado (devices, device_enroll_codes) y un PIN errado desde él (login_throttle)
  // Un enlace de activación: lo crea el proveedor (la app solo puede consumirlo)
  await withTenant(t.id, ({ tx }) => tx.insert(tenantActivations).values({ tenantId: t.id, tokenHash: `hash-${t.id}`, expiresAt: new Date(Date.now() + 3600_000) }), { db: usePlatformDb() })
  const device = await enrollTestDevice(t.id)
  await expect(loginOn(device, { tenantId: t.id, userId: t.users.mesera, pin: '0000', ip: 'rls-test' })).rejects.toMatchObject({ code: 'invalid_pin' })
}

const appendOnly = (table: string) => (APPEND_ONLY_TABLES as readonly string[]).includes(table)

const tenantCol = (table: string) => (table === 'tenants' ? 'id' : 'tenant_id')

/** Tablas donde la app no tiene DELETE (0012): borrar es del proveedor o no se hace */
const noAppDelete = (table: string) => table === 'tenant_activations'
/** Columna que el UPDATE de prueba "toca" sin cambiarla: en tenants la app ya no puede escribir id (0012) y en tenant_activations solo used_at (0014) */
const touchCol = (table: string) => (table === 'tenants' ? 'name' : table === 'tenant_activations' ? 'used_at' : tenantCol(table))

describe('aislamiento multi-tenant (RLS)', () => {
  let A: TestTenant
  let B: TestTenant

  beforeAll(async () => {
    A = await createTenant('rls-a')
    B = await createTenant('rls-b')
    await populate(A)
    await populate(B)
  })

  afterAll(() => closeDb())

  it('todas las tablas de public tienen RLS habilitado y forzado, y ninguna falta en TENANT_TABLES', async () => {
    const rows = (await useDb().execute(sql`
      select c.relname, c.relrowsecurity, c.relforcerowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'`)) as unknown as { relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }[]
    expect(rows.map((r) => r.relname).sort()).toEqual([...TENANT_TABLES].sort())
    for (const r of rows) {
      expect(r.relrowsecurity, `${r.relname} sin RLS`).toBe(true)
      expect(r.relforcerowsecurity, `${r.relname} sin FORCE`).toBe(true)
    }
  })

  it('la app se conecta con un rol sin superusuario, sin BYPASSRLS y sin ser dueño de tablas', async () => {
    const [role] = (await useDb().execute(sql`
      select r.rolsuper, r.rolbypassrls,
        (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relowner = r.oid)::int as owned
      from pg_roles r where r.rolname = current_user`)) as unknown as { rolsuper: boolean; rolbypassrls: boolean; owned: number }[]
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false, owned: 0 })
  })

  it('sin tenant fijado no se ve nada', async () => {
    for (const table of TENANT_TABLES) {
      const [r] = (await useDb().execute(sql.raw(`select count(*)::int as n from ${table}`))) as unknown as { n: number }[]
      expect(r!.n, table).toBe(0)
    }
  })

  for (const table of TENANT_TABLES) {
    it(`${table}: A ve solo sus filas y no puede leer, modificar, borrar ni insertar filas de B`, async () => {
      const col = tenantCol(table)
      await withTenant(A.id, async ({ tx }) => {
        const [own] = (await tx.execute(sql.raw(`select count(*)::int as total, count(*) filter (where ${col} <> '${A.id}')::int as foreign from ${table}`))) as unknown as { total: number; foreign: number }[]
        expect(own!.total, `${table} debería tener filas de A`).toBeGreaterThan(0)
        expect(own!.foreign).toBe(0)

        const [seen] = (await tx.execute(sql.raw(`select count(*)::int as n from ${table} where ${col} = '${B.id}'`))) as unknown as { n: number }[]
        expect(seen!.n).toBe(0)

        if (appendOnly(table)) {
          // Solo inserción (0005): ni siquiera sobre filas propias hay UPDATE ni DELETE
          for (const stmt of [`update ${table} set ${col} = ${col} where ${col} = '${B.id}'`, `delete from ${table} where ${col} = '${A.id}'`]) {
            await expect(tx.transaction((sp) => sp.execute(sql.raw(stmt)))).rejects.toMatchObject({ cause: { code: '42501' } })
          }
        } else {
          const touch = touchCol(table)
          const updated = await tx.execute(sql.raw(`update ${table} set ${touch} = ${touch} where ${col} = '${B.id}'`))
          expect(updated.count).toBe(0)
          if (noAppDelete(table)) {
            await expect(tx.transaction((sp) => sp.execute(sql.raw(`delete from ${table} where ${col} = '${B.id}'`)))).rejects.toMatchObject({ cause: { code: '42501' } })
          } else {
            const deleted = await tx.execute(sql.raw(`delete from ${table} where ${col} = '${B.id}'`))
            expect(deleted.count).toBe(0)
          }
        }

        // Copia una fila propia cambiándole el tenant: WITH CHECK debe rechazarla
        const hasId = table !== 'tenants' && !['counters', 'product_modifier_groups', 'payment_allocations', 'order_events', 'idempotency_keys', 'login_throttle'].includes(table)
        const patch = table === 'tenants'
          ? `jsonb_build_object('id', gen_random_uuid(), 'slug', 'x-' || gen_random_uuid())`
          : `jsonb_build_object('tenant_id', '${B.id}'${hasId ? `, 'id', gen_random_uuid()` : ''})`
        await expect(
          tx.transaction((sp) =>
            sp.execute(sql.raw(`insert into ${table} select (jsonb_populate_record(null::${table}, to_jsonb(r) || ${patch})).* from ${table} r limit 1`))
          )
        ).rejects.toMatchObject({ cause: { code: '42501' } })

        // Mover una fila propia a B también viola la política
        await expect(
          tx.transaction((sp) =>
            sp.execute(sql.raw(`update ${table} set ${col} = '${table === 'tenants' ? '00000000-0000-4000-8000-000000000000' : B.id}' where ctid = (select ctid from ${table} limit 1)`))
          )
        ).rejects.toMatchObject({ cause: { code: '42501' } })
      })
    })
  }

  it('un pago solo admite marcar su reverso (voided_at, void_reason): el monto no se reescribe', async () => {
    await withTenant(A.id, async ({ tx }) => {
      const marked = await tx.execute(sql`update payments set void_reason = void_reason where tenant_id = ${A.id}`)
      expect(marked.count).toBeGreaterThan(0)
      await expect(tx.transaction((sp) => sp.execute(sql`update payments set amount = amount + 1`))).rejects.toMatchObject({ cause: { code: '42501' } })
    })
  })

  it('el borrado de lo emitido solo lo hace la función de reinicio y solo en el tenant de demo', async () => {
    await withTenant(A.id, async ({ tx }) => {
      await expect(tx.transaction((sp) => sp.execute(sql`select app_reset_append_only()`))).rejects.toMatchObject({ cause: { code: '42501' } })
    })
    await expect(useDb().execute(sql`select app_reset_append_only()`)).rejects.toMatchObject({ cause: { code: '42501' } })
  })

  it('B tampoco ve nada de A (simetría)', async () => {
    await withTenant(B.id, async ({ tx }) => {
      for (const table of TENANT_TABLES) {
        const [r] = (await tx.execute(sql.raw(`select count(*)::int as n from ${table} where ${tenantCol(table)} = '${A.id}'`))) as unknown as { n: number }[]
        expect(r!.n, table).toBe(0)
      }
    })
  })

  it('el QR público resuelve solo su tenant y mesa, y un token inventado no resuelve nada', async () => {
    const token = await withTenant(A.id, async ({ tx }) => {
      const [r] = (await tx.execute(sql`select qr_token from tables where label = '1'`)) as unknown as { qr_token: string }[]
      return r!.qr_token
    })
    expect(await resolveQr(token)).toEqual({ tenantId: A.id, tableId: A.table('1') })
    expect(await resolveQr('token-que-no-existe-123')).toBeNull()
  })

  it('la app no ve ni escribe platform.accounts: solo fija billing_starts_on, una vez, en su tenant', async () => {
    const T = await createTenant('rls-bill')
    await usePlatformDb().insert(platformAccounts).values({ tenantId: T.id, kind: 'pago', freeMonths: 2 })
    const app = useDb()
    const denied = { cause: { code: '42501' } }
    // Sin USAGE sobre el esquema: ni leer ni escribir directo
    await expect(withTenant(T.id, ({ tx }) => tx.execute(sql`select free_months from platform.accounts`), { db: app })).rejects.toMatchObject(denied)
    for (const col of ['free_months = 0', 'kind = \'demo\'', 'cut_day = 1', 'price_override = 1', 'billing_starts_on = \'2020-01-01\'']) {
      await expect(withTenant(T.id, ({ tx }) => tx.execute(sql.raw(`update platform.accounts set ${col} where tenant_id = '${T.id}'`)), { db: app })).rejects.toMatchObject(denied)
    }
    // Por la función: fija billing_starts_on solo si es NULL
    const call = (id: string, d: string) => withTenant(id, async ({ tx }) => ((await tx.execute(sql`select app_set_billing_start(${d}::date) as ok`)) as unknown as { ok: boolean }[])[0]!.ok, { db: app })
    expect(await call(T.id, '2027-01-05')).toBe(true)
    expect(await call(T.id, '2030-01-05')).toBe(false)
    const [acc] = await usePlatformDb().select().from(platformAccounts).where(eq(platformAccounts.tenantId, T.id))
    expect(acc).toMatchObject({ billingStartsOn: '2027-01-05', freeMonths: 2, kind: 'pago', cutDay: 5 })
    // Solo ve su propia cuenta; con otro tenant fijado no toca la ajena
    const other = await createTenant('rls-bill2')
    await usePlatformDb().insert(platformAccounts).values({ tenantId: other.id, kind: 'pago' })
    const seen = await withTenant(T.id, async ({ tx }) => (await tx.execute(sql`select * from app_account_billing()`)) as unknown as { billing_starts_on: string }[], { db: app })
    expect(seen).toHaveLength(1)
    expect(seen[0]!.billing_starts_on).toBe('2027-01-05')
    expect(await call(other.id, '2027-02-05')).toBe(true)
    const [mine] = await usePlatformDb().select().from(platformAccounts).where(eq(platformAccounts.tenantId, T.id))
    expect(mine!.billingStartsOn).toBe('2027-01-05')
  })
})
