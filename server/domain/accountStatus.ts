import { eq } from 'drizzle-orm'
import { tenants } from '../db/schema'
import type { TenantCtx } from '../db/tenant'
import { DomainError, notFound } from './errors'
import type { TenantStatus } from './platform/status'

/** Pedidos nuevos y pedido QR: lo que vende un bar pausado */
export const SUSPENDED_MESSAGE = 'Tu cuenta está pausada: por ahora no se pueden crear pedidos nuevos. Puedes cobrar y cerrar lo que ya estaba abierto.'

/** Estado de la cuenta del bar (solo lo cambia el proveedor; la app lo lee) */
export async function loadAccountStatus(ctx: TenantCtx): Promise<TenantStatus> {
  const [row] = await ctx.tx.select({ status: tenants.status }).from(tenants).where(eq(tenants.id, ctx.tenantId))
  if (!row) throw notFound('Tenant')
  return row.status as TenantStatus
}

/**
 * 423 `tenant_suspended` si la cuenta está pausada. `whileSuspended` es la lista blanca de escrituras
 * que siguen permitidas para cerrar lo que ya estaba abierto (cobros, cierres, anulaciones, recogidos).
 * Una escritura nueva queda bloqueada por defecto.
 */
export async function assertWritable(ctx: TenantCtx, opts: { whileSuspended?: boolean; message?: string } = {}) {
  if (opts.whileSuspended) return
  if ((await loadAccountStatus(ctx)) === 'suspended') {
    throw new DomainError(423, 'tenant_suspended', opts.message ?? SUSPENDED_MESSAGE)
  }
}
