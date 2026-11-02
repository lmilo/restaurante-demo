// Crea el archivo de entorno local a partir de .env.example con las claves de
// desarrollo de docker-compose y un sello de sesión aleatorio. No imprime
// valores: los secretos no deben terminar en la terminal ni en logs.
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const target = resolve(root, '.env')

if (existsSync(target) && !process.argv.includes('--force')) {
  console.log('Ya existe el archivo de entorno; usa --force para regenerarlo.')
  process.exit(0)
}

// Claves solo de desarrollo, iguales a docker-compose.yml y docker/postgres-init.sql
const devPasswords = { restaurante_app: 'restaurante_app_dev', restaurante: 'restaurante_dev' }

const content = readFileSync(resolve(root, '.env.example'), 'utf8')
  .split('\n')
  .map((line) => {
    const match = line.match(/^(\w+)=postgresql:\/\/(\w+):<clave>@(.*)$/)
    if (match) return `${match[1]}=postgresql://${match[2]}:${devPasswords[match[2]]}@${match[3]}`
    if (line.startsWith('NUXT_SESSION_PASSWORD=')) return `NUXT_SESSION_PASSWORD=${randomBytes(32).toString('hex')}`
    // Local: /demo encendido de forma explícita (en producción queda en false)
    if (line.startsWith('NUXT_DEMO_MODE=')) return 'NUXT_DEMO_MODE=true'
    return line
  })
  .join('\n')

writeFileSync(target, content, { mode: 0o600 })
console.log('Archivo de entorno creado (permisos 600).')
