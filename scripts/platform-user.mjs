// Usuarios del panel de proveedor (Otra Ronda). Necesita DATABASE_URL_PLATFORM y NUXT_PLATFORM_SECRET_KEY en .env.
//
//   pnpm platform:user --email a@b.co --name "Camilo"   # crea; pide la contraseña dos veces, sin eco
//   pnpm platform:user --email a@b.co --reset-2fa       # borra el 2FA y cierra sus sesiones
//   pnpm platform:user --email a@b.co --disable         # desactiva y cierra sus sesiones
//   pnpm platform:user --email a@b.co --enable
//
// La contraseña nunca va por argumento ni se imprime. Con stdin que no es una terminal (pipe, pruebas)
// se lee una sola línea. El primer ingreso web enrola el 2FA.
import { createInterface } from 'node:readline'
import { parseArgs } from 'node:util'
import { closeDb } from '../server/db/client'
import { DomainError } from '../server/domain/errors'
import { createPlatformUser, resetTwoFactor, setActive } from '../server/domain/platform/users'

const USAGE = `Uso:
  pnpm platform:user --email <correo> --name <nombre>     crea el usuario (contraseña por stdin)
  pnpm platform:user --email <correo> --reset-2fa | --disable | --enable`

function fail(msg) {
  console.error(`${msg}\n\n${USAGE}`)
  process.exit(1)
}

let values
try {
  ;({ values } = parseArgs({
    options: { email: { type: 'string' }, name: { type: 'string' }, 'reset-2fa': { type: 'boolean' }, disable: { type: 'boolean' }, enable: { type: 'boolean' } }
  }))
} catch (err) {
  fail(err instanceof Error ? err.message : String(err))
}

const email = values.email ?? ''
if (!email) fail('--email es obligatorio.')
const actions = ['reset-2fa', 'disable', 'enable'].filter((k) => values[k])
if (actions.length > 1) fail('Usa una sola de --reset-2fa, --disable, --enable.')
if (actions.length && values.name) fail('--name solo sirve al crear.')

/** Lee una línea sin mostrar lo que se teclea (modo raw); sin TTY, la primera línea de stdin */
function readSecret(prompt) {
  if (!process.stdin.isTTY) {
    return new Promise((resolve) => {
      const rl = createInterface({ input: process.stdin })
      rl.once('line', (line) => {
        // resolve antes de close: close() emite 'close' de forma síncrona y ganaría con ''
        resolve(line)
        rl.close()
      })
      rl.once('close', () => resolve(''))
    })
  }
  return new Promise((resolve, reject) => {
    process.stderr.write(prompt)
    let buf = ''
    process.stdin.setRawMode(true)
    process.stdin.resume()
    process.stdin.setEncoding('utf8')
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\u0003') {
          cleanup()
          return reject(new Error('Cancelado'))
        }
        if (ch === '\r' || ch === '\n') {
          cleanup()
          process.stderr.write('\n')
          return resolve(buf)
        }
        if (ch === '\u007f' || ch === '\b') buf = buf.slice(0, -1)
        else buf += ch
      }
    }
    const cleanup = () => {
      process.stdin.off('data', onData)
      process.stdin.setRawMode(false)
      process.stdin.pause()
    }
    process.stdin.on('data', onData)
  })
}

try {
  if (values['reset-2fa']) {
    await resetTwoFactor(email)
    console.log(`2FA reiniciado para ${email}. Sus sesiones se cerraron; en su próximo ingreso configura el 2FA de nuevo.`)
  } else if (values.disable) {
    await setActive(email, false)
    console.log(`${email} desactivado. Sus sesiones se cerraron.`)
  } else if (values.enable) {
    await setActive(email, true)
    console.log(`${email} activado.`)
  } else {
    if (!values.name) fail('--name es obligatorio al crear.')
    const password = await readSecret('Contraseña (mínimo 12 caracteres): ')
    if (process.stdin.isTTY) {
      const again = await readSecret('Repite la contraseña: ')
      if (again !== password) {
        console.error('Las contraseñas no coinciden. No se creó nada.')
        process.exit(1)
      }
    }
    const u = await createPlatformUser({ email, name: values.name, password })
    console.log(`Usuario creado: ${u.email}. En su primer ingreso al panel configurará el 2FA.`)
  }
} catch (err) {
  if (err instanceof DomainError) console.error(`${err.message}`)
  // Un error de drizzle trae el SQL con sus parámetros (correo, hash): solo se muestra la causa de postgres
  else console.error(`Error inesperado: ${err?.cause?.message ?? err?.code ?? err?.name ?? 'desconocido'}`)
  process.exitCode = 1
} finally {
  await closeDb()
}
