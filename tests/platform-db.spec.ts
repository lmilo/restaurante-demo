import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, useDb, usePlatformDb } from '../server/db/client'
import { TENANT_TABLES, tenantActivations } from '../server/db/schema'
import { withTenant } from '../server/db/tenant'
import { setModules } from '../server/domain/platform/modules'
import { loadSettings } from '../server/domain/menu'
import { sha256 } from '../server/domain/devices'
import { createOrder } from '../server/domain/orders'
import { createTenant, enrollTestDevice, setTestModules, type TestTenant } from './helpers'

const ROOT = join(import.meta.dirname, '..')
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (['node_modules', '.nuxt', '.output'].includes(f) ? [] : statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]))

const denied = { cause: { code: '42501' } }
const rows = async <T>(q: Promise<unknown>) => (await q) as unknown as T[]

describe('base del panel de proveedor (rol restaurante_platform y schema platform)', () => {
  let A: TestTenant
  let B: TestTenant

  beforeAll(async () => {
    A = await createTenant('plat-a')
    B = await createTenant('plat-b')
    await enrollTestDevice(A.id)
  })
  afterAll(() => closeDb())

  describe('la app no entra a lo del proveedor', () => {
    it('no lee platform.users ni ninguna otra tabla del schema', async () => {
      for (const t of ['users', 'sessions', 'price_list', 'accounts', 'charges', 'audit_log']) {
        await expect(useDb().execute(sql.raw(`select 1 from platform.${t} limit 1`))).rejects.toMatchObject(denied)
      }
    })

    it('no cambia status ni modules, ni siquiera de su propio tenant', async () => {
      for (const set of [`status = 'suspended'`, `modules = '{}'::jsonb`, `status_changed_at = now()`, `slug = 'otro'`]) {
        await expect(withTenant(A.id, ({ tx }) => tx.execute(sql.raw(`update tenants set ${set}`)))).rejects.toMatchObject(denied)
      }
    })

    it('sigue pudiendo actualizar lo suyo en tenants (ajustes, nombre)', async () => {
      await withTenant(A.id, async ({ tx }) => {
        const r = await tx.execute(sql`update tenants set name = name, settings = settings`)
        expect(r.count).toBe(1)
      })
    })

    it('no ejecuta los agregados del panel', async () => {
      await expect(useDb().execute(sql`select * from platform_tenant_overview()`)).rejects.toMatchObject(denied)
      await expect(useDb().execute(sql`select * from platform_devices_overview()`)).rejects.toMatchObject(denied)
    })

    it('no crea ni borra activaciones; solo las lee y las consume', async () => {
      await expect(
        withTenant(A.id, ({ tx }) => tx.insert(tenantActivations).values({ tenantId: A.id, tokenHash: 'x', expiresAt: new Date() }))
      ).rejects.toMatchObject({ cause: { code: '42501' } })
      await expect(withTenant(A.id, ({ tx }) => tx.execute(sql`delete from tenant_activations`))).rejects.toMatchObject(denied)
    })

    it('una tabla nueva en platform no hereda grants para la app (ALTER DEFAULT PRIVILEGES de 0001 es solo de public)', async () => {
      const r = await rows<{ n: number }>(
        useDb().execute(sql`
          select count(*)::int as n from information_schema.role_table_grants
          where grantee = 'restaurante_app' and table_schema = 'platform'`)
      )
      expect(r[0]!.n).toBe(0)
      const [usage] = await rows<{ ok: boolean }>(useDb().execute(sql`select has_schema_privilege('restaurante_app', 'platform', 'USAGE') as ok`))
      expect(usage!.ok).toBe(false)
    })
  })

  describe('restaurante_platform', () => {
    it('no es superusuario, no tiene BYPASSRLS ni es dueño de nada', async () => {
      const [role] = await rows<{ current_user: string; rolsuper: boolean; rolbypassrls: boolean; rolcreatedb: boolean; rolcreaterole: boolean; owned: number }>(
        usePlatformDb().execute(sql`
          select current_user, r.rolsuper, r.rolbypassrls, r.rolcreatedb, r.rolcreaterole,
            (select count(*) from pg_class c where c.relowner = r.oid)::int as owned
          from pg_roles r where r.rolname = current_user`)
      )
      expect(role).toEqual({ current_user: 'restaurante_platform', rolsuper: false, rolbypassrls: false, rolcreatedb: false, rolcreaterole: false, owned: 0 })
    })

    it('sin tenant fijado no ve ninguna fila de tenant', async () => {
      for (const table of TENANT_TABLES) {
        const [r] = await rows<{ n: number }>(usePlatformDb().execute(sql.raw(`select count(*)::int as n from ${table}`)))
        expect(r!.n, table).toBe(0)
      }
    })

    it('bajo withTenant(A) no ve filas de B en tenants, users, devices ni orders', async () => {
      await withTenant(
        A.id,
        async ({ tx }) => {
          for (const [table, col] of [['tenants', 'id'], ['users', 'tenant_id'], ['devices', 'tenant_id'], ['orders', 'tenant_id'], ['order_events', 'tenant_id']] as const) {
            const [r] = await rows<{ own: number; other: number }>(
              tx.execute(sql.raw(`select count(*) filter (where ${col} = '${A.id}')::int as own, count(*) filter (where ${col} <> '${A.id}')::int as other from ${table}`))
            )
            expect(r!.other, table).toBe(0)
            if (table !== 'orders' && table !== 'order_events') expect(r!.own, table).toBeGreaterThan(0)
          }
        },
        { db: usePlatformDb() }
      )
    })

    it('no inserta ni mueve filas hacia otro tenant (WITH CHECK)', async () => {
      await expect(
        withTenant(A.id, ({ tx }) => tx.execute(sql`update users set tenant_id = ${B.id} where id = ${A.users.admin}`), { db: usePlatformDb() })
      ).rejects.toMatchObject(denied)
    })

    it('no escribe donde no tiene permiso (productos, órdenes, pagos) ni borra eventos', async () => {
      await withTenant(
        A.id,
        async ({ tx }) => {
          for (const stmt of ['update products set name = name', 'delete from orders', 'insert into payments select * from payments', 'delete from order_events', 'update order_events set type = type']) {
            await expect(tx.transaction((sp) => sp.execute(sql.raw(stmt)))).rejects.toMatchObject(denied)
          }
        },
        { db: usePlatformDb() }
      )
    })
  })

  describe('setModules', () => {
    it('con el rol de plataforma cambia los módulos, conserva el resto y emite settings.updated', async () => {
      const ctx = await withTenant(A.id, async (c) => {
        await setModules(c, { qrOrdering: true })
        return c
      }, { db: usePlatformDb() })
      expect(ctx.events.map((e) => e.type)).toEqual(['settings.updated'])
      const s = await A.as('admin', (c) => loadSettings(c))
      expect(s.modules).toEqual({ cashier: true, qrOrdering: true, publicMenu: false })
      await setTestModules(A, { qrOrdering: false })
    })

    it('con el rol de la app falla por permiso y no cambia nada', async () => {
      await expect(withTenant(A.id, (c) => setModules(c, { cashier: false }))).rejects.toMatchObject(denied)
      expect((await A.as('admin', (c) => loadSettings(c))).modules.cashier).toBe(true)
    })

    it('un tenant no toca los módulos de otro', async () => {
      await setTestModules(B, { publicMenu: true })
      expect((await A.as('admin', (c) => loadSettings(c))).modules.publicMenu).toBe(false)
      await setTestModules(B, { publicMenu: false })
    })

    it('settings ya no guarda modules: viven solo en la columna', async () => {
      const [r] = await rows<{ has: boolean }>(
        withTenant(A.id, ({ tx }) => tx.execute(sql`select (settings ? 'modules') as has from tenants`), { db: usePlatformDb() })
      )
      expect(r!.has).toBe(false)
    })
  })

  describe('app_resolve_activation', () => {
    const create = (t: TestTenant, patch: Partial<typeof tenantActivations.$inferInsert> = {}) => {
      const token = `tok-${crypto.randomUUID()}`
      return withTenant(
        t.id,
        async ({ tx }) => {
          await tx.insert(tenantActivations).values({ tenantId: t.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3600_000), ...patch })
          return token
        },
        { db: usePlatformDb() }
      )
    }
    const resolve = async (token: string) => rows<{ tenant_id: string; slug: string }>(useDb().execute(sql`select * from app_resolve_activation(${sha256(token)})`))

    it('un token vigente resuelve a su tenant', async () => {
      expect(await resolve(await create(A))).toEqual([{ tenant_id: A.id, slug: A.slug }])
    })

    it('usado, revocado, vencido o inventado no resuelven', async () => {
      expect(await resolve(await create(A, { usedAt: new Date() }))).toEqual([])
      expect(await resolve(await create(A, { revokedAt: new Date() }))).toEqual([])
      expect(await resolve(await create(A, { expiresAt: new Date(Date.now() - 1000) }))).toEqual([])
      expect(await resolve('token-que-no-existe')).toEqual([])
    })

    it('la app lo consume (used_at) bajo su tenant y deja de resolver', async () => {
      const token = await create(B)
      expect(await resolve(token)).toHaveLength(1)
      await withTenant(B.id, ({ tx }) => tx.execute(sql`update tenant_activations set used_at = now() where token_hash = ${sha256(token)}`))
      expect(await resolve(token)).toEqual([])
    })
  })

  describe('agregados para el panel', () => {
    type Overview = { id: string; slug: string; modules: Record<string, boolean>; devices_active: number; orders_7d: number; has_admin: boolean; activation_pending: boolean; last_activity: Date | null; kind: string | null }
    const overview = () => rows<Overview>(usePlatformDb().execute(sql`select * from platform_tenant_overview()`))

    it('platform_tenant_overview trae una fila por tenant, sin necesitar tenant fijado', async () => {
      const all = await overview()
      // El dueño ve todos los tenants; el rol de plataforma, solo a través de la función
      expect(all.map((r) => r.id)).toEqual(expect.arrayContaining([A.id, B.id]))
      expect(new Set(all.map((r) => r.id)).size).toBe(all.length)
      const a = all.find((r) => r.id === A.id)!
      const b = all.find((r) => r.id === B.id)!
      expect(a).toMatchObject({ slug: A.slug, devices_active: 1, has_admin: true, modules: { cashier: true, qrOrdering: false, publicMenu: false }, kind: null })
      expect(b).toMatchObject({ slug: B.slug, devices_active: 0, orders_7d: 0, has_admin: true })
    })

    it('cuenta pedidos recientes, actividad y activación pendiente', async () => {
      const C = await createTenant('plat-c')
      expect((await overview()).find((r) => r.id === C.id)).toMatchObject({ orders_7d: 0, activation_pending: false, last_activity: null })
      await C.as('mesera', (ctx) => createOrder(ctx, { channel: 'mesa', tableId: C.table('1') }))
      await withTenant(C.id, ({ tx }) => tx.insert(tenantActivations).values({ tenantId: C.id, tokenHash: `h-${C.id}`, expiresAt: new Date(Date.now() + 3600_000) }), { db: usePlatformDb() })
      const c = (await overview()).find((r) => r.id === C.id)!
      expect(c).toMatchObject({ orders_7d: 1, activation_pending: true })
      expect(c.last_activity).not.toBeNull()
    })

    it('el overview no expone columnas de negocio', async () => {
      const [first] = await overview()
      expect(Object.keys(first!).sort()).toEqual(
        ['activation_pending', 'billing_cycle', 'billing_starts_on', 'created_at', 'cut_day', 'devices_active', 'free_months', 'has_admin', 'id', 'kind', 'last_activity', 'modules', 'name', 'orders_7d', 'price_override', 'second_site', 'slug', 'status']
      )
    })

    it('platform_devices_overview lista los aparatos con su tenant', async () => {
      const devs = await rows<{ tenant_id: string; tenant_slug: string }>(usePlatformDb().execute(sql`select * from platform_devices_overview()`))
      expect(devs.filter((d) => d.tenant_id === A.id)).toHaveLength(1)
      expect(devs.find((d) => d.tenant_id === A.id)!.tenant_slug).toBe(A.slug)
    })
  })

  describe('lista de precios', () => {
    it('la migración deja la lista vigente desde 2026-11-04', async () => {
      const r = await rows<{ item: string; amount: number }>(
        usePlatformDb().execute(sql`select item, amount from platform.price_list where effective_from = '2026-11-04' order by item`)
      )
      expect(Object.fromEntries(r.map((x) => [x.item, x.amount]))).toEqual({ base: 99000, qrOrdering: 29000, cashier: 39000, all: 149000, installation: 800000 })
    })

    it('rechaza montos negativos, correos con mayúsculas y estados inválidos', async () => {
      const db = usePlatformDb()
      await expect(db.execute(sql`insert into platform.price_list (item, amount, effective_from) values ('base', -1, '2030-01-01')`)).rejects.toMatchObject({ cause: { code: '23514' } })
      await expect(db.execute(sql`insert into platform.users (email, name, password_hash) values ('A@B.co', 'x', 'x')`)).rejects.toMatchObject({ cause: { code: '23514' } })
      await expect(withTenant(A.id, ({ tx }) => tx.execute(sql`update tenants set status = 'zombi'`), { db: usePlatformDb() })).rejects.toMatchObject({ cause: { code: '23514' } })
    })
  })

  describe('quién importa usePlatformDb', () => {
    it('solo server/api/platform, server/domain/platform, server/db y scripts (y los tests)', () => {
      const allowed = ['server/api/platform/', 'server/domain/platform/', 'server/db/', 'scripts/']
      const offenders = [...files(join(ROOT, 'server')), ...files(join(ROOT, 'app'))]
        .filter((f) => /\.(ts|vue|mjs|js)$/.test(f))
        .map((f) => relative(ROOT, f))
        .filter((f) => readFileSync(join(ROOT, f), 'utf8').includes('usePlatformDb'))
        .filter((f) => !allowed.some((a) => f.startsWith(a)))
      expect(offenders).toEqual([])
    })
  })
})
