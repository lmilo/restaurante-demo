import type { H3Event } from 'h3'
import { z, type ZodType } from 'zod'
import type { Role } from '../../shared/types'
import { withTenant, type TenantCtx } from '../db/tenant'
import { DomainError } from '../domain/errors'

export interface Auth {
  userId: string
  tenantId: string
  role: Role
  name: string
}

/** Traduce errores de dominio y de validación a respuestas HTTP con `data.code` estable */
export function toHttpError(err: unknown) {
  if (err instanceof DomainError) {
    return createError({ statusCode: err.statusCode, statusMessage: err.code, message: err.message, data: { code: err.code, ...err.data } })
  }
  if (err instanceof z.ZodError) {
    return createError({
      statusCode: 400,
      statusMessage: 'validation_error',
      message: 'Datos inválidos',
      data: { code: 'validation_error', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) }
    })
  }
  // Violación de unicidad o FK que se coló: 409 en vez de 500
  const pg = err as { code?: string }
  if (pg?.code === '23505') return createError({ statusCode: 409, statusMessage: 'conflict', message: 'Registro duplicado', data: { code: 'conflict' } })
  if (pg?.code === '23503') return createError({ statusCode: 400, statusMessage: 'invalid_reference', message: 'Referencia inválida', data: { code: 'invalid_reference' } })
  return err
}

export async function requireAuth(event: H3Event, roles?: Role[]): Promise<Auth> {
  const session = await getUserSession(event)
  const user = session.user
  if (!user) throw createError({ statusCode: 401, statusMessage: 'unauthenticated', message: 'Inicia sesión', data: { code: 'unauthenticated' } })
  if (roles && !roles.includes(user.role)) {
    throw createError({ statusCode: 403, statusMessage: 'forbidden', message: 'Tu rol no tiene acceso', data: { code: 'forbidden', roles } })
  }
  return { userId: user.id, tenantId: user.tenantId, role: user.role, name: user.name }
}

/**
 * Handler autenticado: valida rol, abre transacción con el tenant de la sesión
 * (RLS) y traduce errores. `roles: null` = cualquier usuario autenticado.
 */
export function defineStaffHandler<T>(roles: Role[] | null, fn: (event: H3Event, ctx: TenantCtx, auth: Auth) => Promise<T>) {
  return defineEventHandler(async (event) => {
    const auth = await requireAuth(event, roles ?? undefined)
    try {
      return await withTenant(auth.tenantId, (ctx) => fn(event, ctx, auth), { actorId: auth.userId })
    } catch (err) {
      throw toHttpError(err)
    }
  })
}

export async function body<T>(event: H3Event, schema: ZodType<T>): Promise<T> {
  const raw = await readBody(event).catch(() => undefined)
  const r = schema.safeParse(raw ?? {})
  if (!r.success) throw toHttpError(r.error)
  return r.data
}

export function query<T>(event: H3Event, schema: ZodType<T>): T {
  const r = schema.safeParse(getQuery(event))
  if (!r.success) throw toHttpError(r.error)
  return r.data
}

export function param(event: H3Event, name: string): string {
  const v = getRouterParam(event, name)
  const r = z.uuid().safeParse(v)
  if (!r.success) throw toHttpError(new DomainError(400, 'invalid_id', `Parámetro ${name} inválido`))
  return r.data
}

export function idempotencyKey(event: H3Event): string | undefined {
  return getHeader(event, 'idempotency-key') ?? undefined
}
