import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { closeDb } from '../server/db/client'
import { addItems, createOrder, pickupItems, sendOrder, unpickupItems } from '../server/domain/orders'
import { jsonTextHasNul, urlHasNul } from '../server/utils/nul'
import { billingStartDate, isoDate, isoMonth } from '../server/utils/schemas'
import { parsePesos, pesosError } from '../shared/utils/money'
import { createTenant } from './helpers'

type G = Record<string, unknown>
const g = globalThis as unknown as G
interface FakeEvent {
  method: string
  path: string
  headers: Record<string, string>
  rawBody?: string
}
let api: typeof import('../server/utils/api')
let nulGuard: (event: FakeEvent) => Promise<void>

beforeAll(async () => {
  g.createError = (o: { statusCode: number; message?: string; statusMessage?: string; data?: unknown }) => Object.assign(new Error(o.message ?? o.statusMessage), o)
  g.getHeader = (e: FakeEvent, name: string) => e.headers[name.toLowerCase()]
  g.defineEventHandler = (fn: unknown) => fn
  g.defineNitroPlugin = (fn: unknown) => fn
  g.readRawBody = async (e: FakeEvent) => e.rawBody
  g.readBody = async (e: FakeEvent) => (e.rawBody ? JSON.parse(e.rawBody) : undefined)
  api = await import('../server/utils/api')
  nulGuard = (await import('../server/middleware/nul-guard')).default as unknown as (event: FakeEvent) => Promise<void>
})
afterAll(() => closeDb())

const status = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    return e as { statusCode: number; message: string; data?: { code?: string } }
  }
  return null
}
const parse = (schema: z.ZodType, v: unknown) => {
  const r = schema.safeParse(v)
  return r.success ? null : (api.toHttpError(r.error) as { statusCode: number; message: string })
}

describe('parsePesos estricto y compartido', () => {
  it('acepta enteros con miles en punto o espacio, y el signo $', () => {
    for (const raw of ['150.000', '150 000', '150000', '$150.000', '$ 150.000', ' 1.500.000 ', '0', '1 500 000']) {
      expect(parsePesos(raw), raw).toBe(Number(raw.replace(/[^\d]/g, '')))
    }
  })
  it('rechaza decimales, comas, negativos, letras, miles mal puestos y vacío (null, nunca un número inventado)', () => {
    for (const raw of ['150.000,00', '150,5', '-150000', 'abc', '15a0', '1.50.000', '1.5000', '150.00', '', '   ', '$', '1e6', '+150000', '150.000.']) {
      expect(parsePesos(raw), raw).toBeNull()
    }
    expect(parsePesos(null)).toBeNull()
    expect(parsePesos(undefined)).toBeNull()
  })
  it('pesosError: vacío solo falla si es obligatorio', () => {
    expect(pesosError('')).toBeNull()
    expect(pesosError('', { required: true })).toMatch(/Escribe una cifra/)
    expect(pesosError('150.000,00')).toMatch(/solo números enteros/)
    expect(pesosError('150.000', { required: true })).toBeNull()
  })
})

describe('fechas reales de calendario', () => {
  it('isoDate: 2028-02-31 y 2028-13-01 → 400 en español; 2028-02-29 (bisiesto) pasa', () => {
    expect(isoDate().safeParse('2028-02-29').success).toBe(true)
    for (const bad of ['2028-02-31', '2028-13-01', '2027-02-29', '0000-01-01', '10000-01-01', '2028-1-1', 'hoy']) {
      const e = parse(isoDate(), bad)
      expect(e, bad).toMatchObject({ statusCode: 400 })
      expect(e!.message, bad).toMatch(/Usa el formato|no existe|fuera del rango/)
    }
  })
  it('isoMonth: 0000-01, 2026-13 y meses muy lejanos → 400; el mes actual pasa', () => {
    const now = new Date()
    const current = now.toISOString().slice(0, 7)
    expect(isoMonth().safeParse(current).success).toBe(true)
    expect(isoMonth().safeParse('2024-01').success).toBe(true)
    for (const bad of ['0000-01', '2026-13', '2026-00', '2023-12', '9999-12', '2026-1']) {
      expect(parse(isoMonth(), bad), bad).toMatchObject({ statusCode: 400 })
    }
  })
  it('billingStartDate: de 2024-01-01 a hoy + 2 años', () => {
    const y = new Date().getUTCFullYear()
    expect(billingStartDate().safeParse('2024-01-01').success).toBe(true)
    expect(billingStartDate().safeParse(`${y + 1}-06-15`).success).toBe(true)
    expect(parse(billingStartDate(), '2023-12-31')!.message).toMatch(/entre el 1 de enero de 2024/)
    expect(parse(billingStartDate(), `${y + 3}-06-15`)).toMatchObject({ statusCode: 400 })
    expect(parse(billingStartDate(), '2028-02-31')!.message).toMatch(/no existe/)
  })
  it('un error de fecha de Postgres que se cuele es 400, no 500', () => {
    for (const code of ['22007', '22008']) {
      const err = Object.assign(new Error('Failed query: insert into platform_charges ... params: 2028-02-31'), { cause: { code } })
      const e = api.toHttpError(err) as { statusCode: number; message: string }
      expect(e.statusCode).toBe(400)
      expect(e.message).not.toMatch(/Failed query|insert/)
    }
  })
})

describe('NUL (\\u0000)', () => {
  const ev = (over: Partial<FakeEvent>): FakeEvent => ({ method: 'GET', path: '/api/auth/staff', headers: {}, ...over })

  it('helpers: %00 en la URL, NUL crudo y la escapa JSON; el texto «\\\\u0000» legítimo no cuenta', () => {
    expect(urlHasNul('/api/auth/staff?tenant=a%00b')).toBe(true)
    expect(urlHasNul('/api/x?q=a%00')).toBe(true)
    expect(urlHasNul('/api/auth/staff?tenant=ab')).toBe(false)
    expect(jsonTextHasNul('{"name":"a\\u0000b"}')).toBe(true)
    expect(jsonTextHasNul(`{"name":"a\u0000b"}`)).toBe(true)
    expect(jsonTextHasNul('{"name":"a\\\\u0000b"}')).toBe(false)
    expect(jsonTextHasNul('{"name":"normal"}')).toBe(false)
  })

  it('el filtro responde 400 uniforme (sin SQL) al slug con NUL en query', async () => {
    const err = await nulGuard(ev({ path: '/api/auth/staff?tenant=a%00b' })).catch((e) => e)
    expect(err).toMatchObject({ statusCode: 400, data: { code: 'validation_error' } })
    expect(JSON.stringify({ m: err.message, d: err.data })).not.toMatch(/select|insert|Failed query|app_resolve_tenant/)
  })
  it('también en un param de ruta y en el cuerpo JSON de cualquier POST', async () => {
    await expect(nulGuard(ev({ path: '/api/public/menu/by-slug/a%00b' }))).rejects.toMatchObject({ statusCode: 400 })
    await expect(
      nulGuard(ev({ method: 'POST', path: '/api/auth/login', headers: { 'content-type': 'application/json' }, rawBody: '{"tenant":"a\\u0000b","pin":"1111"}' }))
    ).rejects.toMatchObject({ statusCode: 400 })
  })
  it('deja pasar las peticiones normales y los cuerpos que no son JSON', async () => {
    await expect(nulGuard(ev({ path: '/api/auth/staff?tenant=demo' }))).resolves.toBeUndefined()
    await expect(
      nulGuard(ev({ method: 'POST', path: '/api/x', headers: { 'content-type': 'application/json' }, rawBody: '{"name":"Café"}' }))
    ).resolves.toBeUndefined()
    await expect(nulGuard(ev({ method: 'POST', path: '/api/admin/menu/import', headers: { 'content-type': 'text/csv' }, rawBody: 'a\u0000b' }))).resolves.toBeUndefined()
  })
  it('respaldo: un 22021/22P05 de Postgres es 400 y no filtra el SQL', () => {
    for (const code of ['22021', '22P05']) {
      const err = Object.assign(new Error('Failed query: select app_resolve_tenant($1)\nparams: a\u0000b'), { cause: { code } })
      const e = api.toHttpError(err) as { statusCode: number; message: string; data?: unknown }
      expect(e.statusCode).toBe(400)
      expect(JSON.stringify({ m: e.message, d: e.data })).not.toMatch(/Failed query|select|params/)
    }
  })
})

describe('zodEs: mensajes en español en runtime', () => {
  it('el plugin de Nitro registra el traductor y una petición inválida sale en español', async () => {
    const plugin = (await import('../server/plugins/zod-es')).default as unknown as () => void
    plugin()
    const schema = z.object({ name: z.string().min(2), qty: z.number().int(), email: z.email(), role: z.enum(['a', 'b']) })
    const cases: [unknown, RegExp][] = [
      [{ qty: 1, email: 'a@b.co', role: 'a' }, /es obligatorio/],
      [{ name: 'a', qty: 1, email: 'a@b.co', role: 'a' }, /al menos 2 caracteres|no puede estar vacío/],
      [{ name: 'ab', qty: 'x', email: 'a@b.co', role: 'a' }, /debe ser un número/],
      [{ name: 'ab', qty: 1, email: 'nope', role: 'a' }, /no es un correo válido/],
      [{ name: 'ab', qty: 1, email: 'a@b.co', role: 'z' }, /debe ser uno de: a, b/]
    ]
    for (const [input, re] of cases) {
      const e = parse(schema, input)!
      expect(e.statusCode).toBe(400)
      expect(e.message).toMatch(re)
      expect(e.message).not.toMatch(/Invalid|Too small|expected|Required/i)
    }
  })
  it('un POST con cuerpo inválido por body() devuelve el mensaje en español', async () => {
    const event = { method: 'POST', path: '/x', headers: {}, rawBody: JSON.stringify({ month: 5 }) }
    const err = await api.body(event as never, z.object({ month: z.string() })).catch((e) => e)
    expect(err.statusCode).toBe(400)
    expect(err.message).toMatch(/\(month\): debe ser texto/)
  })
})

describe('H-1: errores de estado de ítem hablan español', () => {
  it('recoger y deshacer no muestran el estado interno en inglés', async () => {
    const t = await createTenant('b3')
    const o = await t.as('mesera', (ctx) => createOrder(ctx, { channel: 'llevar' }))
    await t.as('mesera', (ctx) => addItems(ctx, o.id, [{ productId: t.product('PIC-PAS'), qty: 1 }]))
    const sent = await t.as('mesera', (ctx) => sendOrder(ctx, o.id))
    const id = sent.sent[0]!
    const notSent = await t.as('mesera', (ctx) => unpickupItems(ctx, o.id, [id])).catch((e) => e)
    expect(notSent).toMatchObject({ code: 'invalid_transition' })
    expect(notSent.message).toBe('No se puede deshacer: ese plato está enviado a cocina')
    await t.as('mesera', (ctx) => pickupItems(ctx, o.id, [id]))
    const again = await t.as('mesera', (ctx) => pickupItems(ctx, o.id, [id])).catch((e) => e)
    expect(again.message).toBe('Ese plato no se puede recoger: ya fue recogido')
    for (const m of [notSent.message, again.message]) expect(m).not.toMatch(/\b(sent|picked_up|draft|void)\b/)
  })
})
