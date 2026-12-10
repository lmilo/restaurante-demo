import { eq } from 'drizzle-orm'
import { categories, products, tenants } from './schema'
import { DEMO_TENANT } from './seed-data'
import { PLACEHOLDER_FISCAL, gridTables, newTenantSettings, provisionTenant, setCounters } from './provision'
import { resetTenantData, stableId } from './seed'
import { nextCounter, withTenant } from './tenant'

/**
 * Segundo tenant de demo, para mostrar el perfil sin caja: una sola estación, carta pública y
 * pedido por QR. Genérico a propósito (nada de la marca de demo). No lleva historial, así que los
 * tableros nacen vacíos y no hay pagos que sembrar. Los dispositivos autorizados sobreviven al reinicio.
 */
export const SIMPLE_TENANT_SLUG = 'demo-simple'
export const SIMPLE_TENANT_ID = stableId('tenant:demo-simple')

const SIMPLE_CATEGORIES = [
  { key: 'cervezas', name: 'Cervezas' },
  { key: 'tragos', name: 'Tragos' },
  { key: 'picar', name: 'Para picar' }
]

const SIMPLE_PRODUCTS = [
  { category: 'cervezas', name: 'Cerveza nacional', description: 'Botella de 330 ml, bien fría.', price: 6000 },
  { category: 'cervezas', name: 'Cerveza importada', description: 'Botella de 330 ml.', price: 10000 },
  { category: 'cervezas', name: 'Michelada', description: 'Cerveza con limón, sal y salsas.', price: 11000 },
  { category: 'tragos', name: 'Mojito', description: 'Ron blanco, limón, hierbabuena y soda.', price: 20000 },
  { category: 'tragos', name: 'Margarita', description: 'Tequila, triple sec y limón.', price: 23000 },
  { category: 'tragos', name: 'Gin tonic', description: 'Con limón, en copa balón.', price: 28000 },
  { category: 'picar', name: 'Nachos', description: 'Totopos con queso fundido y guacamole.', price: 22000 },
  { category: 'picar', name: 'Papas fritas', description: 'Porción grande con salsas de la casa.', price: 14000 }
]

/**
 * Deja `demo-simple` como la semilla, cada vez: borra lo que haya (resetTenantData, que respeta los
 * dispositivos y los contadores `events`/`demo_epoch`) y vuelve a crearlo. `created` es true solo
 * si el tenant no existía antes. El borrado de pagos y eventos lo permite `app_reset_append_only`
 * porque 0010 incluye este slug.
 */
export async function seedSimpleDemo(opts: { actorId?: string | null } = {}): Promise<{ created: boolean }> {
  return withTenant(SIMPLE_TENANT_ID, async (ctx) => {
    const { tx, tenantId } = ctx
    const [existing] = await tx.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, tenantId))
    await resetTenantData(ctx)
    const id = (name: string) => stableId(`${SIMPLE_TENANT_SLUG}:${name}`)
    const name = 'Bar Demo Simple'
    const base = newTenantSettings({ name, cashier: false, qrOrdering: true, publicMenu: true })
    const settings = { ...base, brand: { ...base.brand, tagline: 'Buena música, buen ambiente' } }
    const sk = await provisionTenant(ctx, {
      slug: SIMPLE_TENANT_SLUG,
      name,
      nit: DEMO_TENANT.nit,
      taxRegime: DEMO_TENANT.taxRegime,
      fiscalConfig: PLACEHOLDER_FISCAL,
      settings,
      location: { name, address: 'Dirección de ejemplo' },
      users: [
        { key: 'admin', name: 'Andrea (admin)', role: 'admin', pin: '1111' },
        { key: 'mesera', name: 'Camila', role: 'mesero', pin: '3333' }
      ],
      stations: [{ key: 'barra', name: 'Barra', sort: 1 }],
      floorName: 'Salón',
      tables: gridTables(6, 3),
      id,
      qrToken: (label) => stableId(`${SIMPLE_TENANT_SLUG}:qr:${label}`).replaceAll('-', '').slice(0, 22)
    })
    const stationId = sk.stationIds.barra!
    const categoryIds: Record<string, string> = {}
    for (const [i, c] of SIMPLE_CATEGORIES.entries()) {
      categoryIds[c.key] = id(`category:${c.key}`)
      await tx.insert(categories).values({ id: categoryIds[c.key], tenantId, name: c.name, sort: i + 1, defaultStationId: stationId })
    }
    for (const [i, p] of SIMPLE_PRODUCTS.entries()) {
      await tx.insert(products).values({
        id: id(`product:${i}`),
        tenantId,
        categoryId: categoryIds[p.category]!,
        name: p.name,
        description: p.description,
        price: p.price,
        taxCode: 'INC8',
        stationId,
        sort: i + 1,
        sku: `SIM-${String(i + 1).padStart(2, '0')}`
      })
    }
    await setCounters(ctx, { order_number: 0, fiscal_pos: 0 })
    await nextCounter(tx, tenantId, 'demo_epoch')
    return { created: !existing }
  }, { actorId: opts.actorId ?? null })
}
