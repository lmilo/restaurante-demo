import { randomBytes, randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { products } from '../server/db/schema'
import { stableId, seedTenant } from '../server/db/seed'
import { loginWithPin } from '../server/domain/auth'
import { createEnrollCode, enrollDevice, sha256 } from '../server/domain/devices'
import { usePlatformDb } from '../server/db/client'
import { uuidv7, withTenant, type TenantCtx } from '../server/db/tenant'
import { setModules } from '../server/domain/platform/modules'
import { setStatus, type TenantStatus } from '../server/domain/platform/status'
import type { TenantModules } from '../shared/types'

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

export interface TestDevice {
  id: string
  name: string
  /** Valor de la cookie `device` (en BD solo va su sha256) */
  token: string
  hash: string
}

/** Autoriza un aparato como lo haría el admin: código de un solo uso y canje (cada test, su propia IP) */
export async function enrollTestDevice(tenantId: string, name = 'Tablet de prueba'): Promise<TestDevice> {
  const { code } = await withTenant(tenantId, (ctx) => createEnrollCode(ctx, { name, createdBy: null }))
  const { device, token } = await enrollDevice({ tenantId, code, ip: `enroll-${uuidv7()}` })
  return { ...device, token, hash: sha256(token) }
}

/** Login por PIN desde un aparato autorizado; devuelve también el sid que quedó vivo en el aparato */
export async function loginOn(device: TestDevice, input: { tenantId: string; userId: string; pin: string; ip?: string }) {
  const sessionId = randomUUID()
  const user = await loginWithPin({ ...input, ip: input.ip ?? `ip-${uuidv7()}`, deviceId: device.id, sessionId })
  return { user, sessionId }
}

/** Cambia los módulos del plan como lo haría el proveedor (el rol de la app no puede escribirlos) */
export const setTestModules = (t: Pick<TestTenant, 'id'>, patch: Partial<TenantModules>) =>
  withTenant(t.id, (ctx) => setModules(ctx, patch), { db: usePlatformDb() })

/** Cambia el estado de la cuenta como lo haría el proveedor (el rol de la app no puede escribir `tenants.status`) */
export const setTestStatus = (t: Pick<TestTenant, 'id'>, status: TenantStatus) =>
  withTenant(t.id, (ctx) => setStatus(ctx, { status, reason: 'prueba', actorId: null }), { db: usePlatformDb() })
