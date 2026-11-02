// Capturas aisladas por proceso: cada agente lanza su propio Chromium, así varios
// pueden verificar UI en paralelo sin pisarse las pestañas del MCP de playwright.
//
// Uso:
//   node scripts/shot.mjs --url http://localhost:3210/mesera --out docs/screens/x.png \
//     [--pin 3333] [--user "Camila"] [--size 390x844] [--wait 800] [--full] [--theme dark] [--click "texto"]...
//   --pin    autoriza el navegador como dispositivo y luego inicia sesión con ese PIN
//   --device solo autoriza el navegador como dispositivo (sin sesión)
//   El dispositivo se autoriza con un código directo en BD (pnpm device:code): requiere .env local
//   --click  hace clic en el primer elemento con ese texto visible (repetible, en orden)
//   --eval   ejecuta JS en la página después de los clics (para preparar estados)
// Imprime errores de consola de la página para detectar fallos de hidratación.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

const args = process.argv.slice(2)
const opt = { clicks: [] }
for (let i = 0; i < args.length; i++) {
  const k = args[i].replace(/^--/, '')
  if (k === 'full') opt.full = true
  else if (k === 'device') opt.device = true
  else if (k === 'click') opt.clicks.push(args[++i])
  else opt[k] = args[++i]
}
if (!opt.url || !opt.out) {
  console.error('Faltan --url y --out')
  process.exit(1)
}

const [width, height] = (opt.size ?? '1440x900').split('x').map(Number)
const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width, height },
  colorScheme: opt.theme === 'dark' ? 'dark' : 'light',
  deviceScaleFactor: 1,
})
const page = await context.newPage()
const consoleErrors = []
page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()) })
page.on('pageerror', e => consoleErrors.push(String(e)))

/** Autoriza este navegador como dispositivo: código directo en BD (pnpm device:code) y POST /api/auth/device */
async function enrollDevice(origin, name = 'Capturas') {
  const { code } = JSON.parse(execFileSync('pnpm', ['-s', 'device:code', '--json', '--name', name], { cwd: ROOT, encoding: 'utf8' }))
  const res = await context.request.post(`${origin}/api/auth/device`, { data: { code } })
  if (!res.ok()) {
    console.error(`No se pudo autorizar el dispositivo: ${res.status()}`)
    process.exit(1)
  }
}

if (opt.pin || opt.device) {
  const origin = new URL(opt.url).origin
  // Nitro responde 503 mientras compila en frío: reintenta hasta ~30 s
  let res
  for (let i = 0; i < 30; i++) {
    res = await context.request.get(`${origin}/api/health`)
    if (res.status() !== 503) break
    await new Promise(r => setTimeout(r, 1000))
  }
  await enrollDevice(origin)
}

if (opt.pin) {
  const origin = new URL(opt.url).origin
  let res = await context.request.get(`${origin}/api/auth/staff`)
  // El login exige userId: se elige por --user (nombre) o por el PIN conocido de la demo
  const DEMO_PIN_USER = { 1111: 'Andrea', 2222: 'Julián', 3333: 'Camila', 4444: 'Sofía', 5555: 'Ramiro' }
  const who = opt.user ?? DEMO_PIN_USER[opt.pin]
  const staff = res.ok() ? (await res.json()).users : []
  const user = staff.find(u => who && u.name.startsWith(who))
  if (!user) {
    console.error(`No encontré usuario para el PIN dado; usa --user "<nombre>"`)
    process.exit(1)
  }
  res = await context.request.post(`${origin}/api/auth/login`, { data: { pin: opt.pin, userId: user.id } })
  if (!res.ok()) {
    console.error(`Login falló: ${res.status()}`)
    process.exit(1)
  }
}

await page.goto(opt.url, { waitUntil: 'networkidle' })
for (const text of opt.clicks) {
  await page.getByText(text, { exact: false }).first().click()
  await page.waitForTimeout(300)
}
if (opt.eval) await page.evaluate(opt.eval)
await page.waitForTimeout(Number(opt.wait ?? 800))
await page.screenshot({ path: opt.out, fullPage: Boolean(opt.full) })
await browser.close()

console.log(`OK ${opt.out}`)
if (consoleErrors.length) console.log(`Errores de consola (${consoleErrors.length}):\n- ${consoleErrors.join('\n- ')}`)
