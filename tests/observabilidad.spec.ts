import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createLogger, redact, safeRoute } from '../server/utils/logger'

const capture = () => {
  const lines: string[] = []
  return { lines, log: createLogger((l) => lines.push(l)) }
}

describe('logger JSON', () => {
  it('escribe level, msg, time y el contexto', () => {
    const { lines, log } = capture()
    log.child({ scope: 'x' }).info('hola', { tenantId: 't1' })
    const o = JSON.parse(lines[0]!)
    expect(o).toMatchObject({ level: 'info', msg: 'hola', scope: 'x', tenantId: 't1' })
    expect(Date.parse(o.time)).not.toBeNaN()
  })

  it('no filtra campos sensibles, ni anidados', () => {
    const { lines, log } = capture()
    log.warn('x', {
      pin: '1234',
      password: 'v-pw-8',
      cookie: 'c=1',
      authorization: 'Bearer abc',
      token: 'v-token-9',
      body: { name: 'Ana Pérez', document: '123' },
      nested: { sessionToken: 'zzz', ok: 1 },
      headers: [{ Cookie: 'a=b' }]
    })
    const out = lines[0]!
    for (const leak of ['1234', 'v-pw-8', 'c=1', 'Bearer', 'v-token-9', 'Ana', '123', 'zzz', 'a=b']) expect(out).not.toContain(leak)
    expect(JSON.parse(out).nested.ok).toBe(1)
  })

  it('el contexto no puede pisar level ni msg', () => {
    const { lines, log } = capture()
    log.error('real', { level: 'debug', msg: 'falso' })
    expect(JSON.parse(lines[0]!)).toMatchObject({ level: 'error', msg: 'real' })
  })

  it('un error de Postgres se reduce a nombre, código y primera línea (sin parámetros)', () => {
    const err = Object.assign(new Error('Failed query: insert into t values ($1)\nparams: Ana,1234'), { cause: { code: '23505' } })
    const o = redact({ err }) as { err: Record<string, unknown> }
    expect(o.err.errCode).toBe('23505')
    expect(JSON.stringify(o)).not.toContain('Ana')
  })

  it('respeta el nivel mínimo', () => {
    const lines: string[] = []
    createLogger((l) => lines.push(l), {}, 'warn').info('no')
    expect(lines).toEqual([])
  })

  it('safeRoute enmascara tokens y ids y quita el query string', () => {
    expect(safeRoute('/api/public/menu/abcdefghijklmnopqrstuvwx?x=1')).toBe('/api/public/menu/:id')
    expect(safeRoute('/api/orders/5d1e3b2a-1111-2222-3333-444455556666/items')).toBe('/api/orders/:id/items')
    expect(safeRoute('/m/demo')).toBe('/m/demo')
  })
})

type G = Record<string, unknown>
const g = globalThis as unknown as G

describe('GET /api/health', () => {
  const state = { db: true, listener: true, user: false }
  let handler: (e: { status?: number }) => Promise<Record<string, unknown>>

  beforeAll(async () => {
    g.defineEventHandler = (fn: unknown) => fn
    g.setResponseStatus = (e: { status?: number }, s: number) => void (e.status = s)
    g.getUserSession = async () => ({ user: state.user ? { id: 'u' } : null })
    vi.doMock('../server/db/client', () => ({
      useDb: () => ({
        execute: async () => {
          if (!state.db) throw new Error('down')
          return []
        }
      })
    }))
    vi.doMock('../server/realtime/listener', () => ({ checkListener: async () => state.listener }))
    handler = (await import('../server/api/health.get')).default as unknown as typeof handler
  })
  afterEach(() => Object.assign(state, { db: true, listener: true, user: false }))

  it('con base y listener arriba responde ok sin conteos para anónimos', async () => {
    const e: { status?: number } = {}
    expect(await handler(e)).toEqual({ ok: true, db: 'ok', listener: 'ok' })
    expect(e.status).toBeUndefined()
  })

  it('con sesión suma sseSubscribers', async () => {
    state.user = true
    expect(await handler({})).toMatchObject({ ok: true, sseSubscribers: expect.any(Number) })
  })

  it('503 si cae la base', async () => {
    state.db = false
    const e: { status?: number } = {}
    expect(await handler(e)).toEqual({ ok: false, db: 'down', listener: 'ok' })
    expect(e.status).toBe(503)
  })

  it('503 si cae el listener de eventos', async () => {
    state.listener = false
    const e: { status?: number } = {}
    expect(await handler(e)).toEqual({ ok: false, db: 'ok', listener: 'down' })
    expect(e.status).toBe(503)
  })
})
