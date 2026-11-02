import type { H3Event } from 'h3'
import { z, type ZodType } from 'zod'
import type { Role } from '../../shared/types'
import { eq } from 'drizzle-orm'
import type { Tx } from '../db/client'
import { counters, users } from '../db/schema'
import { withTenant, type TenantCtx } from '../db/tenant'
import { DEMO_TENANT_ID } from '../db/seed'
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

interface SessionAuth extends Auth {
  /** users.session_version con el que se emitió la sesión (sesiones viejas sin v = 1) */
  sessionVersion: number
  /** Solo en sesiones de marco de /demo */
  demoEpoch?: number
  frame: boolean
}

const revoked = () =>
  new DomainError(401, 'session_revoked', 'Tu sesión ya no es válida. Vuelve a entrar con tu PIN.')

/** Lee la sesión y valida el rol, sin tocar la base */
async function readAuth(event: H3Event, roles?: Role[]): Promise<SessionAuth> {
  const session = await getUserSession(event)
  const user = session.user
  if (!user) throw createError({ statusCode: 401, statusMessage: 'unauthenticated', message: 'Inicia sesión', data: { code: 'unauthenticated' } })
  if (roles && !roles.includes(user.role)) {
    throw createError({ statusCode: 403, statusMessage: 'forbidden', message: 'Tu rol no tiene acceso', data: { code: 'forbidden', roles } })
  }
  return {
    userId: user.id,
    tenantId: user.tenantId,
    role: user.role,
    name: user.name,
    sessionVersion: session.secure?.v ?? 1,
    demoEpoch: session.secure?.demoEpoch,
    frame: String(session.id ?? '').startsWith('demo-frame:')
  }
}

/**
 * La sesión es una cookie sellada: sin esta consulta un usuario desactivado o con
 * otro rol seguiría operando hasta que venza. Una lectura por PK en la transacción
 * que ya abre el handler.
 */
async function assertSessionCurrent(tx: Tx, auth: SessionAuth) {
  const [u] = await tx
    .select({ active: users.active, role: users.role, v: users.sessionVersion })
    .from(users)
    .where(eq(users.id, auth.userId))
  if (!u || !u.active || u.role !== auth.role || u.v !== auth.sessionVersion) throw revoked()
  if (auth.frame) {
    const [c] = await tx.select({ value: counters.value }).from(counters).where(eq(counters.name, 'demo_epoch'))
    if ((c?.value ?? 0) !== auth.demoEpoch) {
      throw new DomainError(401, 'invalid_demo_frame', 'El enlace del modo presentación venció. Recarga /demo.')
    }
  }
}

/** Una sesión revocada borra su cookie para que el cliente no quede en un bucle de 401 */
async function onRevoked(event: H3Event, auth: SessionAuth, err: unknown) {
  if (err instanceof DomainError && err.code === 'session_revoked' && !auth.frame) await clearUserSession(event)
}

export async function requireAuth(event: H3Event, roles?: Role[]): Promise<Auth> {
  const auth = await readAuth(event, roles)
  try {
    await withTenant(auth.tenantId, ({ tx }) => assertSessionCurrent(tx, auth))
  } catch (err) {
    await onRevoked(event, auth, err)
    throw toHttpError(err)
  }
  return { userId: auth.userId, tenantId: auth.tenantId, role: auth.role, name: auth.name }
}

/**
 * Handler autenticado: valida rol, abre transacción con el tenant de la sesión
 * (RLS), comprueba que la sesión siga vigente y traduce errores.
 * `roles: null` = cualquier usuario autenticado.
 */
export function defineStaffHandler<T>(roles: Role[] | null, fn: (event: H3Event, ctx: TenantCtx, auth: Auth) => Promise<T>) {
  return defineEventHandler(async (event) => {
    const session = await readAuth(event, roles ?? undefined)
    const auth: Auth = { userId: session.userId, tenantId: session.tenantId, role: session.role, name: session.name }
    try {
      return await withTenant(
        auth.tenantId,
        async (ctx) => {
          await assertSessionCurrent(ctx.tx, session)
          return fn(event, ctx, auth)
        },
        { actorId: auth.userId }
      )
    } catch (err) {
      await onRevoked(event, session, err)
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

/** Endpoints del modo presentación: 404 si NUXT_DEMO_MODE no está activo en runtime */
export function assertDemoMode(event: H3Event) {
  if (!useRuntimeConfig(event).demoMode) {
    throw createError({ statusCode: 404, statusMessage: 'not_found', message: 'No disponible', data: { code: 'demo_disabled' } })
  }
}

/** Solo el tenant sembrado de demo se reinicia, guiona o enmarca */
export function assertDemoTenant(auth: Auth) {
  if (auth.tenantId !== DEMO_TENANT_ID) {
    throw createError({ statusCode: 403, statusMessage: 'forbidden', message: 'Solo disponible en el tenant de demo', data: { code: 'forbidden' } })
  }
}
