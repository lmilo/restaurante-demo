import { beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'

/**
 * Los handlers usan los auto-imports de Nitro (createError, getHeader, readBody…).
 * Aquí se sustituyen por equivalentes mínimos para probar la lógica propia:
 * traducción de errores, cuerpo inválido y comprobación de Origin.
 */
type G = Record<string, unknown>
const g = globalThis as unknown as G
interface FakeEvent {
  method: string
  headers: Record<string, string>
  rawBody?: string
}
let api: typeof import('../server/utils/api')
let originCheck: (event: FakeEvent) => void

beforeAll(async () => {
  g.createError = (o: { statusCode: number; message?: string; statusMessage?: string; data?: unknown }) => Object.assign(new Error(o.message ?? o.statusMessage), o)
  g.getHeader = (e: FakeEvent, name: string) => e.headers[name.toLowerCase()]
  g.defineEventHandler = (fn: unknown) => fn
  g.readBody = async (e: FakeEvent) => {
    if (!e.rawBody) return undefined
    return JSON.parse(e.rawBody)
  }
  api = await import('../server/utils/api')
  originCheck = (await import('../server/middleware/origin-check')).default as unknown as (event: FakeEvent) => void
})

const wrapped = (code: string, constraint?: string) =>
  Object.assign(new Error('Failed query: insert into "products" ("id","tenant_id") values (default,$1)\nparams: 5d1e,QA6-P'), {
    cause: Object.assign(new Error('pg'), { code, constraint_name: constraint })
  })

describe('toHttpError: errores de la base', () => {
  it('23505 desenvuelve err.cause y responde 409 en español con el nombre de la entidad', () => {
    const e = api.toHttpError(wrapped('23505', 'categories_tenant_name_uq')) as { statusCode: number; message: string }
    expect(e.statusCode).toBe(409)
    expect(e.message).toBe('Ya existe una categoría con ese nombre')
    expect((api.toHttpError(wrapped('23505', 'users_tenant_name_active_uq')) as { message: string }).message).toBe('Ya existe un usuario activo con ese nombre')
  })

  it('QA2-CAJA-04: la apertura de turno simultánea perdedora responde session_already_open', () => {
    expect(api.toHttpError(wrapped('23505', 'cash_sessions_one_open_uq'))).toMatchObject({
      statusCode: 409,
      statusMessage: 'session_already_open',
      data: { code: 'session_already_open' }
    })
  })

  it('23503 → 400 referencia inexistente; 23514 y 22003 → 400', () => {
    expect(api.toHttpError(wrapped('23503'))).toMatchObject({ statusCode: 400, data: { code: 'invalid_reference' } })
    expect(api.toHttpError(wrapped('23514'))).toMatchObject({ statusCode: 400, data: { code: 'validation_error' } })
    expect(api.toHttpError(wrapped('22003'))).toMatchObject({ statusCode: 400, data: { code: 'validation_error' } })
  })

  it('jamás devuelve el SQL ni los parámetros, ni en un error de pg desconocido', () => {
    for (const code of ['23505', '23503', '23514', '22003', '40001', '42P01']) {
      const e = api.toHttpError(wrapped(code, 'x')) as { message: string; data?: unknown; stack?: string }
      const dump = JSON.stringify({ m: e.message, d: e.data })
      expect(dump).not.toMatch(/Failed query|insert into|params|tenant_id|QA6-P/)
    }
    expect(api.toHttpError(wrapped('42P01'))).toMatchObject({ statusCode: 500 })
  })

  it('un error cualquiera sin código de pg pasa tal cual', () => {
    const plain = new Error('boom')
    expect(api.toHttpError(plain)).toBe(plain)
  })
})

describe('validación en español', () => {
  const schema = z.object({
    name: z.string().trim().min(1).max(5),
    qty: z.number().int().min(1).max(50),
    id: z.uuid(),
    kind: z.enum(['a', 'b']),
    tags: z.array(z.string()).max(1)
  })

  it('los mensajes de zod salen en español, sin «Invalid input» ni «Too small»', () => {
    const r = schema.safeParse({ name: '', qty: 0.5, id: 'x', kind: 'c', tags: ['a', 'b'] })
    const e = api.toHttpError((r as { error: z.ZodError }).error) as { statusCode: number; data: { issues: { path: string; message: string }[] } }
    expect(e.statusCode).toBe(400)
    const msgs = e.data.issues.map((i) => i.message).join(' | ')
    expect(msgs).not.toMatch(/Invalid|Too small|Too big|Expected|expected|received/)
    expect(e.data.issues.find((i) => i.path === 'name')?.message).toBe('no puede estar vacío')
    expect(e.data.issues.find((i) => i.path === 'id')?.message).toBe('no es un identificador válido')
  })

  it('un campo ausente dice que es obligatorio; un mensaje explícito del esquema gana', () => {
    const e = api.toHttpError(z.object({ pin: z.string().regex(/^\d{4}$/, 'El PIN debe tener 4 dígitos'), name: z.string() }).safeParse({ pin: '1' }).error!) as {
      data: { issues: { path: string; message: string }[] }
    }
    expect(e.data.issues.find((i) => i.path === 'name')?.message).toBe('es obligatorio')
    expect(e.data.issues.find((i) => i.path === 'pin')?.message).toBe('El PIN debe tener 4 dígitos')
  })

  it('assetUrl rechaza segmentos «..» y «.» en rutas del sitio', async () => {
    const { assetUrl } = await import('../server/utils/schemas')
    expect(assetUrl.safeParse('/menu/flan.jpg').success).toBe(true)
    expect(assetUrl.safeParse('https://cdn.example.com/a.jpg').success).toBe(true)
    for (const bad of ['/../etc/passwd', '/menu/../../x', '/./a', '/menu/..']) expect(assetUrl.safeParse(bad).success, bad).toBe(false)
  })

  it('404 con concordancia de género', async () => {
    const { notFound } = await import('../server/domain/errors')
    expect(notFound('Categoría').message).toBe('Categoría no encontrada')
    expect(notFound('Mesa').message).toBe('Mesa no encontrada')
    expect(notFound('Estación').message).toBe('Estación no encontrada')
    expect(notFound('Orden').message).toBe('Orden no encontrada')
    expect(notFound('Producto').message).toBe('Producto no encontrado')
    expect(notFound('Ítem').message).toBe('Ítem no encontrado')
  })
})

describe('body(): JSON roto no es un cuerpo vacío', () => {
  const s = z.object({ a: z.string().optional() })
  const ev = (rawBody?: string): FakeEvent => ({ method: 'POST', headers: {}, rawBody })

  it('JSON inválido → 400 «Cuerpo inválido»', async () => {
    await expect(api.body(ev('{"a": '), s)).rejects.toMatchObject({ statusCode: 400, data: { code: 'invalid_body' } })
  })
  it('cuerpo vacío sí vale como {}', async () => {
    await expect(api.body(ev(), s)).resolves.toEqual({})
  })
})

describe('middleware de Origin (S7)', () => {
  const ev = (method: string, headers: Record<string, string>): FakeEvent => ({ method, headers })
  const blocked = (e: FakeEvent) => {
    try {
      originCheck(e)
    } catch (err) {
      return (err as { statusCode: number }).statusCode
    }
    return null
  }

  it('Origin ajeno en un método mutante → 403', () => {
    expect(blocked(ev('POST', { host: 'localhost:3210', origin: 'https://evil.example' }))).toBe(403)
    expect(blocked(ev('DELETE', { host: 'localhost:3210', origin: 'null' }))).toBe(403)
  })
  it('Origin propio, o Referer propio sin Origin → pasa', () => {
    expect(blocked(ev('POST', { host: 'localhost:3210', origin: 'http://localhost:3210' }))).toBeNull()
    expect(blocked(ev('PATCH', { host: 'localhost:3210', referer: 'http://localhost:3210/admin' }))).toBeNull()
  })
  it('sin Origin ni Referer (curl, tests) → pasa', () => {
    expect(blocked(ev('POST', { host: 'localhost:3210' }))).toBeNull()
  })
  it('Referer ajeno sin Origin → 403', () => {
    expect(blocked(ev('POST', { host: 'localhost:3210', referer: 'https://evil.example/x' }))).toBe(403)
  })
  it('detrás de un túnel: Host = dominio del túnel coincide con el Origin', () => {
    expect(blocked(ev('POST', { host: 'comal.trycloudflare.com', origin: 'https://comal.trycloudflare.com' }))).toBeNull()
    expect(blocked(ev('POST', { host: 'localhost:3210', 'x-forwarded-host': 'comal.trycloudflare.com', origin: 'https://comal.trycloudflare.com' }))).toBeNull()
  })
  it('los métodos de lectura no se revisan', () => {
    expect(blocked(ev('GET', { host: 'localhost:3210', origin: 'https://evil.example' }))).toBeNull()
  })
})
