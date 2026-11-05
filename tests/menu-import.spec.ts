import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../server/db/client'
import { categories, products, stations } from '../server/db/schema'
import { listStations } from '../server/domain/kitchen'
import { applyImport, planImport } from '../server/domain/menuImport'
import { MAX_BYTES, MAX_ROWS, decodeCsv, parseMenuCsv, parsePesos, parseRecords } from '../server/domain/menuImport/csv'
import { createTenant, type TestTenant } from './helpers'

const enc = new TextEncoder()
const failure = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    return e as { statusCode?: number; code?: string; message: string }
  }
  return null
}
const asyncFailure = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e as { statusCode?: number; code?: string; data?: Record<string, unknown> }
  }
  return null
}

describe('importar carta: lector de CSV', () => {
  const HEADER = 'categoria;nombre;precio'

  it('detecta ; , y tab por la primera línea', () => {
    for (const d of [';', ',', '\t']) {
      const rows = parseMenuCsv(['categoria', 'nombre', 'precio'].join(d) + '\n' + ['Bebidas', 'Café', '5000'].join(d))
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ category: 'Bebidas', name: 'Café', price: 5000, errors: [] })
    }
  })

  it('una coma dentro de comillas no cambia el separador', () => {
    const rows = parseMenuCsv(`${HEADER}\nBebidas;"Jugo, grande";5000`)
    expect(rows[0]!.name).toBe('Jugo, grande')
  })

  it('quita el BOM', () => {
    const rows = parseMenuCsv(`﻿${HEADER}\nA;B;1000`)
    expect(rows[0]!.category).toBe('A')
    expect(decodeCsv(new Uint8Array([0xef, 0xbb, 0xbf, 0x61]))).toBe('a')
  })

  it('comillas con separador y salto de línea dentro, "" escapado y CRLF', () => {
    const text = `${HEADER};descripcion\r\nBebidas;"Té; frío";3000;"Línea 1\r\nLínea 2 con ""comillas"""\r\nBebidas;Agua;2000;\r\n`
    const rows = parseMenuCsv(text)
    expect(rows).toHaveLength(2)
    expect(rows[0]!.name).toBe('Té; frío')
    expect(rows[0]!.description).toBe('Línea 1\r\nLínea 2 con "comillas"')
    // La línea cuenta los saltos dentro de comillas: el segundo registro empieza en la 4
    expect(rows.map((r) => r.line)).toEqual([2, 4])
  })

  it('una comilla sin cerrar es un error claro', () => {
    expect(failure(() => parseRecords('a;"b\nc;d'))?.code).toBe('csv_invalid')
  })

  it('windows-1252 cuando no es UTF-8 válido (ñ y tildes)', () => {
    // «Piña» en windows-1252: ñ = 0xF1; «Café» é = 0xE9
    const bytes = new Uint8Array([...enc.encode('categoria;nombre;precio\nBebidas;Pi'), 0xf1, ...enc.encode('a colada;7000\nBebidas;Caf'), 0xe9, ...enc.encode(';3000')])
    const rows = parseMenuCsv(bytes)
    expect(rows.map((r) => r.name)).toEqual(['Piña colada', 'Café'])
  })

  it('precios colombianos', () => {
    for (const [raw, value] of [['$12.000', 12000], ['12.000', 12000], ['12000', 12000], ['12.000,00', 12000], [' 12 000 ', 12000], ['$ 1.250.000', 1250000], ['12000,00', 12000]] as const) {
      expect(parsePesos(raw), raw).toEqual({ ok: true, value })
    }
    for (const raw of ['-5000', '', 'gratis', '12.5', '12,50', '0', '12.00.000', '1.2345']) {
      expect(parsePesos(raw).ok, raw).toBe(false)
    }
    expect((parsePesos('-5000') as { error: string }).error).toMatch(/negativo/)
    expect((parsePesos('12,50') as { error: string }).error).toMatch(/centavos/)
  })

  it('errores de precio llegan por fila, con su línea', () => {
    const rows = parseMenuCsv(`${HEADER}\nA;Bueno;1000\nA;Malo;-5\nA;Texto;abc\nA;Vacío;`)
    expect(rows.map((r) => r.errors.length)).toEqual([0, 1, 1, 1])
    expect(rows[1]!.line).toBe(3)
  })

  it('encabezados con tildes, mayúsculas, espacios y sinónimos', () => {
    const rows = parseMenuCsv(' CATEGORÍA ;  Producto;Precio de Venta ;IVA; Estación ;Descripción;Código\nBebidas;Té;3.000;iva 19;Barra;Frío;T-1')
    expect(rows[0]).toMatchObject({ category: 'Bebidas', name: 'Té', price: 3000, taxCode: 'IVA19', station: 'Barra', description: 'Frío', sku: 'T-1' })
  })

  it('impuesto: variantes y valor desconocido', () => {
    const tax = (v: string) => parseMenuCsv(`${HEADER};impuesto\nA;B;1000;${v}`)[0]!
    expect(tax('inc 8%').taxCode).toBe('INC8')
    expect(tax('IVA 19').taxCode).toBe('IVA19')
    expect(tax('Excluido').taxCode).toBe('EXCL')
    expect(tax('').taxCode).toBeNull()
    expect(tax('xyz').errors[0]).toMatch(/Impuesto/)
  })

  it('faltan columnas obligatorias, archivo vacío o solo encabezado', () => {
    expect(failure(() => parseMenuCsv('nombre;precio\nA;1000'))).toMatchObject({ statusCode: 400, code: 'csv_missing_columns' })
    expect(failure(() => parseMenuCsv('  \n\n'))?.code).toBe('csv_empty')
    expect(failure(() => parseMenuCsv(HEADER))?.code).toBe('csv_empty')
  })

  it('ignora filas totalmente vacías', () => {
    const rows = parseMenuCsv(`${HEADER}\n;;\n\nA;B;1000\n ; ; \n`)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.line).toBe(4)
  })

  it('límites: 256 KB y 500 filas', () => {
    expect(failure(() => parseMenuCsv(`${HEADER}\nA;${'x'.repeat(MAX_BYTES)};1000`))).toMatchObject({ statusCode: 413, code: 'csv_too_large' })
    expect(failure(() => parseMenuCsv(new Uint8Array(MAX_BYTES + 1)))?.code).toBe('csv_too_large')
    const many = (n: number) => `${HEADER}\n` + Array.from({ length: n }, (_, i) => `A;P${i};1000`).join('\n')
    expect(parseMenuCsv(many(MAX_ROWS))).toHaveLength(MAX_ROWS)
    expect(failure(() => parseMenuCsv(many(MAX_ROWS + 1)))).toMatchObject({ statusCode: 400, code: 'csv_too_many_rows' })
  })
})

describe('importar carta: dominio', () => {
  let t: TestTenant
  let other: TestTenant
  let barra: string
  let existingCategory: string
  let existingProduct: { name: string; price: number }
  beforeAll(async () => {
    t = await createTenant('imp')
    other = await createTenant('imp-b')
    barra = (await t.as('admin', (ctx) => listStations(ctx)))[0]!.name
    existingCategory = (await t.as('admin', ({ tx }) => tx.select().from(categories)))[0]!.name
    existingProduct = (await t.as('admin', ({ tx }) => tx.select().from(products)))[0]!
  })
  afterAll(() => closeDb())

  const csv = (...lines: string[]) => parseMenuCsv(['categoria;nombre;precio;impuesto;estacion', ...lines].join('\n'))
  const counts = (tn: TestTenant) =>
    tn.as('admin', async ({ tx }) => ({ products: (await tx.select().from(products)).length, categories: (await tx.select().from(categories)).length }))

  it('dry run no escribe nada y describe el plan', async () => {
    const before = await counts(t)
    const rows = csv(`Importados nuevos;Plato dry;10000;;`, `${existingCategory};${existingProduct.name};9999;;`)
    const ctx = await t.as('admin', async (c) => ({ plan: await planImport(c, rows), c }))
    expect(ctx.plan.counts).toMatchObject({ new: 1, skipDuplicate: 1, error: 0 })
    expect(ctx.plan.newCategories).toEqual(['Importados nuevos'])
    expect(ctx.c.events).toHaveLength(0)
    expect(await counts(t)).toEqual(before)
  })

  it('crea categorías faltantes y productos con los defaults del esquema, con UN solo menu.updated', async () => {
    const rows = csv(`Postres import;Flan A;5000;;`, `Postres import;Flan B;6000;IVA19;${barra}`, `Postres import;Flan C;7000;excluido;`)
    const { c, result } = await t.as('admin', async (c) => ({ c, result: await applyImport(c, rows) }))
    expect(result).toMatchObject({ created: 3, updated: 0, categoriesCreated: 1 })
    expect(c.events.filter((e) => e.type === 'menu.updated')).toHaveLength(1)
    const saved = await t.as('admin', ({ tx }) => tx.select().from(products))
    const flan = (n: string) => saved.find((p) => p.name === n)!
    expect(flan('Flan A')).toMatchObject({ price: 5000, taxCode: 'INC8', isAvailable: true, allergens: [], sort: 0 })
    expect(flan('Flan B').taxCode).toBe('IVA19')
    expect(flan('Flan C').taxCode).toBe('EXCL')
    expect(flan('Flan A').stationId).toBeTruthy()
  })

  it('duplicado en la base se salta; con updateExisting se actualiza el precio', async () => {
    const price = existingProduct.price + 1000
    const rows = csv(`${existingCategory};${existingProduct.name.toUpperCase()};${price};;`)
    const skip = await t.as('admin', (c) => applyImport(c, rows))
    expect(skip).toMatchObject({ created: 0, updated: 0, skipped: 1 })
    const upd = await t.as('admin', async (c) => ({ c, r: await applyImport(c, rows, { updateExisting: true }) }))
    expect(upd.r).toMatchObject({ created: 0, updated: 1 })
    expect(upd.c.events.filter((e) => e.type === 'menu.updated')).toHaveLength(1)
    const now = (await t.as('admin', ({ tx }) => tx.select().from(products))).find((p) => p.name === existingProduct.name)!
    expect(now.price).toBe(price)
    // Reimportar el mismo archivo ya no cambia nada: no hay evento
    const again = await t.as('admin', async (c) => ({ c, r: await applyImport(c, rows, { updateExisting: true }) }))
    expect(again.r).toMatchObject({ updated: 0, skipped: 1 })
    expect(again.c.events).toHaveLength(0)
  })

  it('duplicado dentro del archivo y estación desconocida son error de fila; no se escribe nada', async () => {
    const before = await counts(t)
    const rows = csv(`Cat X;Repetido;1000;;`, `Cat X;repetido;2000;;`, `Cat X;Sin estación;3000;;Nave espacial`)
    const plan = await t.as('admin', (c) => planImport(c, rows))
    expect(plan.rows.map((r) => r.status)).toEqual(['new', 'error', 'error'])
    expect(plan.rows[1]!.errors[0]).toMatch(/línea 2/)
    expect(plan.rows[2]!.errors[0]).toMatch(/Nave espacial/)
    const f = await asyncFailure(t.as('admin', (c) => applyImport(c, rows)))
    expect(f).toMatchObject({ statusCode: 400, code: 'import_has_errors' })
    expect((f!.data as { plan: { hasErrors: boolean } }).plan.hasErrors).toBe(true)
    expect(await counts(t)).toEqual(before)
  })

  it('errores de lectura de la fila (precio) impiden aplicar', async () => {
    const rows = csv(`Cat Y;Precio roto;gratis;;`)
    const f = await asyncFailure(t.as('admin', (c) => applyImport(c, rows)))
    expect(f?.code).toBe('import_has_errors')
  })

  it('aislamiento: importar en A no ve ni toca los productos de B', async () => {
    const name = 'Solo del bar B'
    await other.as('admin', (c) => applyImport(c, csv(`Cat B;${name};4000;;`)))
    // En A, el mismo nombre es nuevo (no duplicado) y la categoría de B no existe
    const plan = await t.as('admin', (c) => planImport(c, csv(`Cat B;${name};1000;;`), { updateExisting: true }))
    expect(plan.counts).toMatchObject({ new: 1, update: 0, skipDuplicate: 0 })
    expect(plan.newCategories).toEqual(['Cat B'])
    await t.as('admin', (c) => applyImport(c, csv(`Cat B;${name};1000;;`), { updateExisting: true }))
    const inB = (await other.as('admin', ({ tx }) => tx.select().from(products))).find((p) => p.name === name)!
    expect(inB.price).toBe(4000)
    const stationsOfB = await other.as('admin', ({ tx }) => tx.select().from(stations))
    expect(inB.stationId && stationsOfB.some((s) => s.id === inB.stationId)).toBeTruthy()
  })
})
