// Alta de un restaurante nuevo (tenant) desde la terminal. Necesita acceso local a la base
// (DATABASE_URL de .env). Corre con tsx: importa el dominio en TS.
//
//   pnpm tenant:create --slug mi-bar --name "Mi Bar" --stations barra --no-cashier \
//     --qr-ordering --public-menu --admin-name "Laura" --admin-pin 1234 [--tables 8]
//
// Crea tenant, local, piso, mesas con QR aleatorio, estaciones y el usuario admin. Sin productos:
// la carta se carga desde Admin. Si el slug ya existe, aborta sin tocar nada.
import { parseArgs } from 'node:util'
import { closeDb } from '../server/db/client'
import { createTenant } from '../server/db/provision'
import { resolveTenantId } from '../server/domain/auth'

const USAGE =
  'Uso: pnpm tenant:create --slug <slug> --name <nombre> --stations barra|cocina|ambas --admin-pin <4 dígitos>\n' +
  '       [--admin-name <nombre>] [--tables <n>] [--no-cashier] [--qr-ordering] [--public-menu] [--base <url>]'

function fail(msg) {
  console.error(`${msg}\n\n${USAGE}`)
  process.exit(1)
}

let values
try {
  ;({ values } = parseArgs({
    options: {
      slug: { type: 'string' },
      name: { type: 'string' },
      stations: { type: 'string' },
      tables: { type: 'string', default: '8' },
      'no-cashier': { type: 'boolean', default: false },
      'qr-ordering': { type: 'boolean', default: false },
      'public-menu': { type: 'boolean', default: false },
      'admin-name': { type: 'string', default: 'Administrador' },
      'admin-pin': { type: 'string' },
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
const adminPin = values['admin-pin'] ?? ''
if (!/^\d{4}$/.test(adminPin)) fail('--admin-pin es obligatorio y tiene 4 dígitos.')
const adminName = values['admin-name'].trim()
if (!adminName || adminName.length > 60) fail('--admin-name no puede quedar vacío (hasta 60 caracteres).')

try {
  if (await resolveTenantId(slug)) {
    console.error(`Ya existe un restaurante con el slug "${slug}". No se cambió nada.`)
    process.exitCode = 1
  } else {
    const r = await createTenant({
      slug,
      name,
      stations: values.stations,
      cashier: !values['no-cashier'],
      qrOrdering: values['qr-ordering'],
      publicMenu: values['public-menu'],
      tables,
      adminName,
      adminPin
    })
    const base = values.base.replace(/\/$/, '')
    console.log(`\nRestaurante creado: ${slug} (${r.tables} mesas, estaciones: ${values.stations}, caja: ${values['no-cashier'] ? 'no' : 'sí'})`)
    console.log(`Entrar: ${base}/login?tenant=${slug}`)
    console.log(`Admin: ${adminName}, con el PIN que pasaste.`)
    console.log(`Autorizar el primer dispositivo: pnpm device:code --tenant ${slug} --base ${base}`)
    if (values['public-menu']) console.log(`Carta pública: ${base}/m/${slug} (vacía hasta cargar productos en Admin)`)
    console.log('')
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
} finally {
  await closeDb()
}
