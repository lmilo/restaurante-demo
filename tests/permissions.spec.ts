import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Matriz de permisos leída de los handlers: cocina cero clics significa que el
 * rol `cocina` no puede escribir nada. Todo handler que no sea GET debe declarar
 * roles explícitos (null = cualquier usuario, incluida cocina) y no incluir `cocina`.
 * El smoke test lo confirma por HTTP (403).
 */
const API = join(import.meta.dirname, '..', 'server', 'api')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : [p]
  })
}

// device.post: canje del código de un solo uso (frenado por IP), antes de que exista sesión
// public/activation: canje del enlace de activación; sin sesión previa (la PONE al final), con Origin propio y freno por IP
// public/orders: pedido del cliente desde el QR; sin sesión, pero con token de mesa, Origin propio y límite (ver el test de abajo)
const PUBLIC_WRITES = ['auth/login.post.ts', 'auth/logout.post.ts', 'auth/device.post.ts', 'public/orders/[qrToken].post.ts', 'public/activation/[token].post.ts']

describe('permisos por rol', () => {
  // server/api/platform tiene su propia autenticación (sesión de proveedor, sin roles de restaurante): se revisa abajo
  const handlers = files(API).filter((f) => f.endsWith('.ts') && !relative(API, f).startsWith('platform/'))
  const writes = handlers.filter((f) => !f.endsWith('.get.ts'))

  it('hay handlers de escritura que revisar', () => {
    expect(writes.length).toBeGreaterThan(30)
  })

  for (const file of writes) {
    const rel = relative(API, file)
    if (PUBLIC_WRITES.includes(rel)) continue
    it(`${rel}: roles explícitos y sin cocina`, () => {
      const src = readFileSync(file, 'utf8')
      const roles = src.match(/defineStaffHandler\(\s*(\[[^\]]*\]|null)/)?.[1] ?? src.match(/requireAuth\(event,\s*(\[[^\]]*\])/)?.[1]
      expect(roles, 'debe usar defineStaffHandler o requireAuth con roles').toBeDefined()
      expect(roles).not.toBe('null')
      expect(roles).not.toContain('cocina')
    })
  }

  it('panel de proveedor: todo handler usa definePlatformHandler (salvo el login, que frena por IP y por cuenta) y nada usa la sesión del personal', () => {
    const platformFiles = files(join(API, 'platform')).filter((f) => f.endsWith('.ts'))
    expect(platformFiles.length).toBeGreaterThan(0)
    for (const f of platformFiles) {
      const src = readFileSync(f, 'utf8')
      const rel = relative(API, f)
      if (rel !== 'platform/auth/login.post.ts') expect(src, rel).toMatch(/definePlatformHandler\(/)
      expect(src, rel).not.toMatch(/getUserSession|setUserSession|requireAuth|defineStaffHandler/)
    }
  })

  it('S4: cocina no lee órdenes, cuentas ni mesas (dinero y comensales ajenos)', () => {
    for (const rel of ['orders/index.get.ts', 'orders/[id]/index.get.ts', 'orders/[id]/bill.get.ts', 'tables/index.get.ts']) {
      const roles = readFileSync(join(API, rel), 'utf8').match(/defineStaffHandler\(\s*(\[[^\]]*\]|null)/)?.[1]
      expect(roles, rel).toBeDefined()
      expect(roles, rel).not.toBe('null')
      expect(roles, rel).not.toContain('cocina')
    }
  })

  it('el pedido público por QR exige Origin del mismo host, límite de tasa e idempotencia', () => {
    const handler = readFileSync(join(API, 'public/orders/[qrToken].post.ts'), 'utf8')
    expect(handler).toMatch(/originStatus\(event\) !== 'same'/)
    expect(handler).toMatch(/submitQrOrder/)
    const domain = readFileSync(join(API, '..', 'domain', 'qrOrders.ts'), 'utf8')
    expect(domain).toMatch(/qrOrderLimiter\.hit/)
    expect(domain).toMatch(/withIdempotency/)
  })

  it('el canje del enlace de activación exige Origin del mismo host, freno por IP y no lee la sesión del personal', () => {
    const handler = readFileSync(join(API, 'public/activation/[token].post.ts'), 'utf8')
    expect(handler).toMatch(/originStatus\(event\) !== 'same'/)
    expect(handler).toMatch(/limiter\.hit/)
    expect(handler).toMatch(/consumeActivation/)
    expect(handler).not.toMatch(/getUserSession|requireAuth|defineStaffHandler/)
  })

  it('S6: /api/health solo publica sseSubscribers con sesión', () => {
    const src = readFileSync(join(API, 'health.get.ts'), 'utf8')
    expect(src).toMatch(/session\.user \? \{ ok: true, sseSubscribers/)
  })

  it('cocina puede leer sus tickets y el all-day (solo lectura)', () => {
    for (const rel of ['kitchen/tickets/index.get.ts', 'kitchen/all-day.get.ts', 'kitchen/stations.get.ts']) {
      expect(readFileSync(join(API, rel), 'utf8')).toMatch(/defineStaffHandler\(null/)
    }
  })
})
