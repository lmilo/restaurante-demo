// Crea el archivo de entorno local a partir de .env.example con las claves de
// desarrollo de docker-compose y un sello de sesión aleatorio. No imprime
// valores: los secretos no deben terminar en la terminal ni en logs.
import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const target = resolve(root, '.env')
const addMissing = process.argv.includes('--add-missing')


// Claves solo de desarrollo, iguales a docker-compose.yml y docker/postgres-init.sql
const devPasswords = {
  restaurante_app: 'restaurante_app_dev',
  restaurante: 'restaurante_dev',
  restaurante_platform: 'restaurante_platform_dev'
}

function fill(line) {
  const match = line.match(/^(\w+)=postgresql:\/\/(\w+):<clave>@(.*)$/)
  if (match) return `${match[1]}=postgresql://${match[2]}:${devPasswords[match[2]]}@${match[3]}`
  if (line.startsWith('NUXT_SESSION_PASSWORD=')) return `NUXT_SESSION_PASSWORD=${randomBytes(32).toString('hex')}`
  if (line.startsWith('NUXT_PLATFORM_SECRET_KEY=')) return `NUXT_PLATFORM_SECRET_KEY=${randomBytes(32).toString('base64')}`
  // Local: /demo encendido de forma explícita (en producción queda en false)
  if (line.startsWith('NUXT_DEMO_MODE=')) return 'NUXT_DEMO_MODE=true'
  return line
}

if (existsSync(target) && addMissing) {
  // Agrega al entorno existente solo las claves del ejemplo que falten; imprime nombres, nunca valores
  const have = new Set(readFileSync(target, 'utf8').split('\n').map((l) => l.match(/^(\w+)=/)?.[1]).filter(Boolean))
  const added = []
  const lines = []
  for (const line of readFileSync(resolve(root, '.env.example'), 'utf8').split('\n')) {
    const name = line.match(/^(\w+)=/)?.[1]
    if (!name || have.has(name)) continue
    lines.push(fill(line))
    added.push(name)
  }
  if (lines.length) appendFileSync(target, `${readFileSync(target, 'utf8').endsWith('\n') ? '' : '\n'}${lines.join('\n')}\n`)
  console.log(added.length ? `Claves agregadas: ${added.join(', ')}` : 'No faltaba ninguna clave.')
  process.exit(0)
}

if (existsSync(target) && !process.argv.includes('--force')) {
  console.log('Ya existe el archivo de entorno; usa --force para regenerarlo.')
  process.exit(0)
}

const content = readFileSync(resolve(root, '.env.example'), 'utf8').split('\n').map(fill).join('\n')

writeFileSync(target, content, { mode: 0o600 })
console.log('Archivo de entorno creado (permisos 600).')
