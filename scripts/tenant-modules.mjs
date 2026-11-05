// Módulos del plan de un restaurante (tenant). Solo el proveedor los cambia: el admin del
// restaurante los ve en Ajustes pero no puede tocarlos. Necesita DATABASE_URL_PLATFORM (rol restaurante_platform).
//
//   pnpm tenant:modules --slug mi-bar                       # muestra los módulos
//   pnpm tenant:modules --slug mi-bar --cashier off --qr-ordering on --public-menu on
//
// Emite settings.updated: las pantallas abiertas del restaurante se actualizan solas.
import { parseArgs } from 'node:util'
import { closeDb, usePlatformDb } from '../server/db/client'
import { withTenant } from '../server/db/tenant'
import { getSettings } from '../server/domain/admin'
import { resolveTenantId } from '../server/domain/auth'
import { setModules } from '../server/domain/platform/modules'

const USAGE = 'Uso: pnpm tenant:modules --slug <slug> [--cashier on|off] [--qr-ordering on|off] [--public-menu on|off]'
const FLAGS = { cashier: 'cashier', 'qr-ordering': 'qrOrdering', 'public-menu': 'publicMenu' }

function fail(msg) {
  console.error(`${msg}\n\n${USAGE}`)
  process.exit(1)
}

let values
try {
  ;({ values } = parseArgs({
    options: { slug: { type: 'string' }, cashier: { type: 'string' }, 'qr-ordering': { type: 'string' }, 'public-menu': { type: 'string' } }
  }))
} catch (err) {
  fail(err instanceof Error ? err.message : String(err))
}

const slug = values.slug ?? ''
if (!slug) fail('--slug es obligatorio.')
const patch = {}
for (const [flag, key] of Object.entries(FLAGS)) {
  const v = values[flag]
  if (v === undefined) continue
  if (v !== 'on' && v !== 'off') fail(`--${flag} debe ser on u off.`)
  patch[key] = v === 'on'
}

const show = (m) => Object.entries(FLAGS).map(([flag, key]) => `  ${flag.padEnd(12)} ${m[key] ? 'on' : 'off'}`).join('\n')

try {
  const tenantId = await resolveTenantId(slug)
  if (!tenantId) {
    console.error(`No existe un restaurante con el slug "${slug}".`)
    process.exitCode = 1
  } else {
    // Con el rol de plataforma: la app no puede escribir `tenants.modules`
    const modules = await withTenant(
      tenantId,
      async (ctx) => {
        if (Object.keys(patch).length) await setModules(ctx, patch)
        return (await getSettings(ctx)).settings.modules
      },
      { db: usePlatformDb() }
    )
    console.log(`\n${slug}${Object.keys(patch).length ? ' (actualizado)' : ''}\n${show(modules)}\n`)
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
} finally {
  await closeDb()
}
