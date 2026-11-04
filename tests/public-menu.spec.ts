import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { updateSettings } from '../server/domain/admin'
import { publicMenuBySlug, resolvePublicMenuTenant } from '../server/domain/publicMenu'
import { createTenant, type TestTenant } from './helpers'

const setPublic = (t: TestTenant, publicMenu: boolean) => t.as('admin', (ctx) => updateSettings(ctx, { modules: { publicMenu } }))
const productIds = (menu: Awaited<ReturnType<typeof publicMenuBySlug>>) => menu.categories.flatMap((c) => c.products.map((p) => p.id))

describe('carta pública por slug', () => {
  let A: TestTenant
  let B: TestTenant
  beforeAll(async () => {
    A = await createTenant('pub-a')
    B = await createTenant('pub-b')
  })
  afterAll(() => closeDb())

  it('con publicMenu=false responde el mismo 404 que un slug inexistente o mal formado', async () => {
    const off = await publicMenuBySlug(A.slug, false).catch((e) => e)
    const missing = await publicMenuBySlug('no-existe-este-slug', false).catch((e) => e)
    const malformed = await publicMenuBySlug('../etc/passwd', false).catch((e) => e)
    for (const e of [off, missing, malformed]) expect(e).toMatchObject({ statusCode: 404, code: 'not_found' })
    expect([off.message, off.data]).toEqual([missing.message, missing.data])
    expect(malformed.message).toBe(missing.message)
  })

  it('con publicMenu=true entrega la carta sin estación, sku ni datos internos', async () => {
    await setPublic(A, true)
    try {
      const menu = await publicMenuBySlug(A.slug, false)
      expect(productIds(menu)).toContain(A.product('JUG-LIM'))
      const json = JSON.stringify(menu)
      for (const internal of ['stationId', '"sku"', 'taxCode', 'soldOutUntil', 'quickNotes', 'cost', '"stations"', '"nit"']) {
        expect(json).not.toContain(internal)
      }
      expect(menu.legal.alcohol).toBeTruthy()
    } finally {
      await setPublic(A, false)
    }
  })

  it('el slug de un tenant no deja ver productos de otro', async () => {
    await setPublic(A, true)
    await setPublic(B, true)
    try {
      const a = productIds(await publicMenuBySlug(A.slug, false))
      const b = productIds(await publicMenuBySlug(B.slug, false))
      expect(a.length).toBeGreaterThan(0)
      expect(a.filter((id) => b.includes(id))).toEqual([])
    } finally {
      await setPublic(A, false)
      await setPublic(B, false)
    }
  })

  it('apagar la carta cierra también el acceso del stream (mismo resolutor)', async () => {
    await setPublic(A, true)
    await expect(resolvePublicMenuTenant(A.slug)).resolves.toBe(A.id)
    await setPublic(A, false)
    await expect(resolvePublicMenuTenant(A.slug)).rejects.toMatchObject({ statusCode: 404 })
  })
})
