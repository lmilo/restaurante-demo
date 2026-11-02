// Código de autorización de dispositivo desde la terminal (primer arranque: nadie autorizado aún).
// Necesita acceso local a la base (DATABASE_URL de .env). Corre con tsx: importa el dominio en TS.
//
// Uso:
//   pnpm device:code                          # código para el tenant por defecto
//   pnpm device:code --name "Portátil caja" --base http://192.168.1.20:3210
//   pnpm -s device:code --json                # {code, url, expiresAt} para scripts (smoke, shot)
//
// Abre la URL en el aparato (o escribe el código en /login). Vence a los 10 min y sirve una vez.
import { closeDb } from '../server/db/client'
import { withTenant } from '../server/db/tenant'
import { resolveTenantId } from '../server/domain/auth'
import { createEnrollCode } from '../server/domain/devices'

const args = process.argv.slice(2)
const opt = { name: 'Primer dispositivo', base: 'http://localhost:3210', tenant: process.env.DEFAULT_TENANT_SLUG || 'demo', json: false }
for (let i = 0; i < args.length; i++) {
  const k = args[i].replace(/^--/, '')
  if (k === 'json') opt.json = true
  else if (k in opt) opt[k] = args[++i]
  else {
    console.error(`Opción desconocida: ${args[i]}`)
    process.exit(1)
  }
}

try {
  const tenantId = await resolveTenantId(opt.tenant)
  if (!tenantId) throw new Error(`No existe el restaurante "${opt.tenant}". ¿Corriste pnpm db:setup?`)
  const code = await withTenant(tenantId, (ctx) => createEnrollCode(ctx, { name: opt.name, createdBy: null }))
  const url = `${opt.base.replace(/\/$/, '')}${code.url}`
  if (opt.json) {
    console.log(JSON.stringify({ code: code.code, url, expiresAt: code.expiresAt }))
  } else {
    const until = new Date(code.expiresAt).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })
    console.log(`\nCódigo de autorización: ${code.code}  (vence a las ${until}, un solo uso)`)
    console.log(`Abre en el dispositivo: ${url}`)
    console.log('o escribe el código en la pantalla de /login.\n')
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
} finally {
  await closeDb()
}
