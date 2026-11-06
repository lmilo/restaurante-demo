import type { H3Event } from 'h3'
import { z, type ZodType } from 'zod'
import type { ModuleKey, Role } from '../../shared/types'
import { withTenant, type TenantCtx } from '../db/tenant'
import { DEMO_TENANT_ID } from '../db/seed'
import { DomainError } from '../domain/errors'
import { assertWritable } from '../domain/accountStatus'
import { assertModule } from '../domain/menu'
import { assertSessionCurrent, type SessionClaims } from '../domain/session'
import './zodEs'

export interface Auth {
  userId: string
  tenantId: string
  role: Role
  name: string
  /** Aparato autorizado de la sesión (no existe en los marcos de /demo) */
  deviceId?: string
}

/** Traduce errores de dominio y de validación a respuestas HTTP con `data.code` estable */
export function toHttpError(err: unknown) {
  if (err instanceof DomainError) {
    return createError({ statusCode: err.statusCode, statusMessage: err.code, message: err.message, data: { code: err.code, ...err.data } })
  }
  if (err instanceof z.ZodError) {
    const issues = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
    const first = issues[0]
    return createError({
      statusCode: 400,
      statusMessage: 'validation_error',
      message: first ? `Datos inválidos${first.path ? ` (${first.path})` : ''}: ${first.message}` : 'Datos inválidos',
      data: { code: 'validation_error', issues }
    })
  }
  const pg = pgError(err)
  if (pg) return pgToHttpError(pg)
  return err
}

interface PgError {
  code: string
  constraint?: string
}

/** drizzle 0.45 envuelve el fallo de postgres en DrizzleQueryError: el código real vive en `cause` */
function pgError(err: unknown): PgError | null {
  let cur = err as { code?: unknown; cause?: unknown; constraint_name?: string; constraint?: string } | undefined
  for (let depth = 0; cur && depth < 4; depth++) {
    if (typeof cur.code === 'string' && /^[0-9A-Z]{5}$/.test(cur.code)) {
      return { code: cur.code, constraint: cur.constraint_name ?? cur.constraint }
    }
    cur = cur.cause as typeof cur
  }
  return null
}

/** Mensaje de unicidad por índice; el SQL y los parámetros nunca llegan al cliente */
const DUPLICATE_MESSAGES: Record<string, { message: string; field: string }> = {
  categories_tenant_name_uq: { message: 'Ya existe una categoría con ese nombre', field: 'name' },
  products_tenant_name_uq: { message: 'Ya existe un producto con ese nombre', field: 'name' },
  stations_tenant_name_uq: { message: 'Ya existe una estación con ese nombre', field: 'name' },
  tables_tenant_label_uq: { message: 'Ya existe una mesa con esa etiqueta', field: 'label' },
  users_tenant_name_active_uq: { message: 'Ya existe un usuario activo con ese nombre', field: 'name' }
}

function pgToHttpError(pg: PgError) {
  switch (pg.code) {
    case '23505':
      // Dos aperturas de turno simultáneas: la perdedora debe recibir el mismo código que la comprobación normal
      if (pg.constraint === 'cash_sessions_one_open_uq') {
        return createError({
          statusCode: 409,
          statusMessage: 'session_already_open',
          message: 'Ya hay un turno de caja abierto',
          data: { code: 'session_already_open' }
        })
      }
      return createError({
        statusCode: 409,
        statusMessage: 'duplicate',
        message: (pg.constraint && DUPLICATE_MESSAGES[pg.constraint]?.message) || 'Ya existe un registro igual',
        data: { code: 'duplicate', field: pg.constraint ? DUPLICATE_MESSAGES[pg.constraint]?.field : undefined }
      })
    case '23503':
      return createError({ statusCode: 400, statusMessage: 'invalid_reference', message: 'Referencia a un registro que no existe', data: { code: 'invalid_reference' } })
    case '23514':
      return createError({ statusCode: 400, statusMessage: 'validation_error', message: 'Algún valor no cumple las reglas del sistema', data: { code: 'validation_error' } })
    case '22003':
      return createError({ statusCode: 400, statusMessage: 'validation_error', message: 'Un número está fuera del rango permitido', data: { code: 'validation_error' } })
    case '22021': // NUL en un text
    case '22P05': // NUL en un jsonb: respaldo del filtro de la entrada (server/middleware/nul-guard.ts)
      return createError({ statusCode: 400, statusMessage: 'validation_error', message: 'El texto contiene caracteres no permitidos', data: { code: 'validation_error' } })
    case '22007': // fecha con formato inválido
    case '22008': // fecha fuera de rango (año 0, mes 13…): el esquema zod ya la filtra, esto es respaldo
      return createError({ statusCode: 400, statusMessage: 'validation_error', message: 'Una fecha no es válida', data: { code: 'validation_error' } })
    case '22P02':
      return createError({ statusCode: 400, statusMessage: 'validation_error', message: 'Un valor tiene un formato inválido', data: { code: 'validation_error' } })
    default:
      // Cualquier otro fallo de BD: 500 genérico, sin SQL ni parámetros en ningún modo
      return createError({ statusCode: 500, statusMessage: 'server_error', message: 'Error interno', data: { code: 'server_error' } })
  }
}

interface SessionAuth extends Auth, SessionClaims {}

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
    frame: String(session.id ?? '').startsWith('demo-frame:'),
    deviceId: session.secure?.d,
    sid: session.secure?.sid,
    // Solo la cookie del tenant de la sesión: la de otro restaurante nunca valida esta sesión
    deviceHash: deviceTokenHash(event, user.tenantId)
  }
}

/** Una sesión revocada borra su cookie para que el cliente no quede en un bucle de 401 */
async function onRevoked(event: H3Event, auth: SessionAuth, err: unknown) {
  if (err instanceof DomainError && (err.code === 'session_revoked' || err.code === 'device_revoked') && !auth.frame) await clearUserSession(event)
}

export async function requireAuth(event: H3Event, roles?: Role[]): Promise<Auth> {
  const auth = await readAuth(event, roles)
  try {
    await withTenant(auth.tenantId, ({ tx }) => assertSessionCurrent(tx, auth))
  } catch (err) {
    await onRevoked(event, auth, err)
    throw toHttpError(err)
  }
  return { userId: auth.userId, tenantId: auth.tenantId, role: auth.role, name: auth.name, deviceId: auth.deviceId }
}

/**
 * Handler autenticado: valida rol, abre transacción con el tenant de la sesión
 * (RLS), comprueba que la sesión siga vigente y traduce errores.
 * `roles: null` = cualquier usuario autenticado.
 */
export function defineStaffHandler<T>(
  roles: Role[] | null,
  fn: (event: H3Event, ctx: TenantCtx, auth: Auth) => Promise<T>,
  opts: { module?: ModuleKey; whileSuspended?: true } = {}
) {
  const readOnly = (method: string) => method === 'GET' || method === 'HEAD' || method === 'OPTIONS'
  return defineEventHandler(async (event) => {
    const session = await readAuth(event, roles ?? undefined)
    const auth: Auth = { userId: session.userId, tenantId: session.tenantId, role: session.role, name: session.name, deviceId: session.deviceId }
    try {
      return await withTenant(
        auth.tenantId,
        async (ctx) => {
          await assertSessionCurrent(ctx.tx, session)
          if (opts.module) await assertModule(ctx, opts.module)
          // Cuenta pausada: toda escritura se bloquea salvo la lista blanca (`whileSuspended`), así un endpoint nuevo nace bloqueado
          if (!readOnly(event.method)) await assertWritable(ctx, { whileSuspended: opts.whileSuspended })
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
  let raw: unknown
  try {
    raw = await readBody(event)
  } catch {
    // Un JSON roto no es un cuerpo vacío: antes se validaba como {} y pasaba
    throw toHttpError(new DomainError(400, 'invalid_body', 'Cuerpo inválido: no es un JSON válido'))
  }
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
