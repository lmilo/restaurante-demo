import { randomBytes } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { products } from '../server/db/schema'
import { stableId, seedTenant } from '../server/db/seed'
import { uuidv7, withTenant, type TenantCtx } from '../server/db/tenant'

export interface TestTenant {
  id: string
  slug: string
  users: { admin: string; cajero: string; mesera: string; cocina: string }
  product: (sku: string) => string
  modifier: (group: string, index: number) => string
  table: (label: string) => string
  /** Ejecuta en una transacción del tenant actuando como `actor` */
  as: <T>(actor: keyof TestTenant['users'], fn: (ctx: TenantCtx) => Promise<T>) => Promise<T>
}

/** Siembra un tenant nuevo (carta y mesas, sin historial) con slug aleatorio */
export async function createTenant(prefix = 't'): Promise<TestTenant> {
  const slug = `${prefix}-${randomBytes(4).toString('hex')}`
  const id = uuidv7()
  await withTenant(id, (ctx) => seedTenant(ctx, { slug, history: false }))
  const sid = (name: string) => stableId(`${slug}:${name}`)
  const users = { admin: sid('user:admin'), cajero: sid('user:cajero'), mesera: sid('user:mesera1'), cocina: sid('user:cocina') }
  return {
    id,
    slug,
    users,
    product: (sku) => sid(`product:${sku}`),
    modifier: (group, index) => sid(`modifier:${group}:${index}`),
    table: (label) => sid(`table:${label}`),
    as: (actor, fn) => withTenant(id, fn, { actorId: users[actor] })
  }
}

export async function setPortions(t: TestTenant, sku: string, portions: number | null) {
  await t.as('admin', ({ tx }) => tx.update(products).set({ portionsLeft: portions }).where(eq(products.id, t.product(sku))))
}
