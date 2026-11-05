// Alta de un restaurante nuevo (tenant) desde la terminal. Necesita acceso local a la base
// (DATABASE_URL_PLATFORM de .env). Corre con tsx: importa el dominio en TS.
//
//   pnpm tenant:create --slug mi-bar --name "Mi Bar" --stations barra --qr-ordering \
//     [--tables 8] [--cashier] [--no-public-menu] [--kind pago|fundador|demo] [--price <cop>] [--cut-day <1-28>] [--base <url>]
//
// La carta pública viene encendida: es parte de la base (PLANES.md). `--no-public-menu` la apaga.
// Crea tenant, local, piso, mesas con QR aleatorio, estaciones y la cuenta del proveedor, SIN usuarios, y
// emite un enlace de activación de 48 h: el dueño crea ahí su PIN. Sin productos: la carta se carga desde Admin.
// Si el slug ya existe, aborta sin tocar nada.
import { parseArgs } from 'node:util'
import { closeDb } from '../server/db/client'
import { createTenantAssisted } from '../server/domain/platform/onboarding'

const USAGE =
  'Uso: pnpm tenant:create --slug <slug> --name <nombre> --stations barra|cocina|ambas\n' +
  '       [--tables <n>] [--cashier] [--qr-ordering] [--no-public-menu]\n' +
  '       [--kind pago|fundador|demo] [--price <cop>] [--cut-day <1-28>] [--base <url>]'

function fail(msg) {
  console.error(`${msg}\n\n${USAGE}`)
  process.exit(1)
}

let values
try {
  ;({ values } = parseArgs({
    allowNegative: true,
    options: {
      slug: { type: 'string' },
      name: { type: 'string' },
      stations: { type: 'string' },
      tables: { type: 'string', default: '8' },
      cashier: { type: 'boolean', default: false },
      'qr-ordering': { type: 'boolean', default: false },
      'public-menu': { type: 'boolean', default: true },
      kind: { type: 'string', default: 'pago' },
      price: { type: 'string' },
      'cut-day': { type: 'string' },
      base: { type: 'string', default: 'http://localhost:3210' }
    }
  }))
} catch (err) {
  fail(err instanceof Error ? err.message : String(err))
}

const slug = values.slug ?? ''
if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug)) fail('--slug es obligatorio: minúsculas, números y guiones (2 a 41 caracteres).')
const name = (values.name ?? '').trim()
if (!name || name.length > 80) fail('--name es obligatorio (hasta 80 caracteres).')
if (!['barra', 'cocina', 'ambas'].includes(values.stations ?? '')) fail('--stations debe ser barra, cocina o ambas.')
const tables = Number(values.tables)
if (!Number.isInteger(tables) || tables < 1 || tables > 200) fail('--tables debe ser un entero entre 1 y 200.')
if (!['pago', 'fundador', 'demo'].includes(values.kind)) fail('--kind debe ser pago, fundador o demo.')
const price = values.price === undefined ? undefined : Number(values.price)
if (price !== undefined && (!Number.isInteger(price) || price < 0)) fail('--price debe ser un entero en COP (0 o más).')
const cutDay = values['cut-day'] === undefined ? undefined : Number(values['cut-day'])
if (cutDay !== undefined && (!Number.isInteger(cutDay) || cutDay < 1 || cutDay > 28)) fail('--cut-day debe ser un entero entre 1 y 28.')

try {
  const base = values.base.replace(/\/$/, '')
  const r = await createTenantAssisted(
    {
      slug,
      name,
      stations: values.stations,
      tables,
      modules: { cashier: values.cashier, qrOrdering: values['qr-ordering'], publicMenu: values['public-menu'] },
      account: { kind: values.kind, priceOverride: price, cutDay }
    },
    null,
    base
  )
  console.log(`\nRestaurante creado: ${slug} (${tables} mesas, estaciones: ${values.stations}, caja: ${values.cashier ? 'sí' : 'no'}, cuenta: ${values.kind})`)
  console.log(`\nEnlace de activación (un solo uso, vence ${r.expiresAt}):\n  ${r.activationUrl}`)
  console.log('\nESTE ES EL ÚNICO MOMENTO EN QUE SE VE EL ENLACE: no queda guardado, solo su huella. Si se pierde, genera otro desde el panel.')
  console.log('El dueño crea su nombre y su PIN al abrirlo; ese mismo paso autoriza su primer dispositivo.')
  if (values['public-menu']) console.log(`Carta pública: ${base}/m/${slug} (vacía hasta cargar productos en Admin)`)
  console.log('')
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
} finally {
  await closeDb()
}
