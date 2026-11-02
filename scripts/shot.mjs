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
//
// Recorridos completos (varios navegadores a la vez, capturas numeradas en --out-dir):
//   node scripts/shot.mjs --flow dispositivos [--base http://localhost:3210] [--out-dir docs/screens/dispositivos]
//   node scripts/shot.mjs --flow demo-auto    # /demo en Automático hasta el último paso, y reinicia la demo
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
/** Autoriza ese navegador como dispositivo: código directo en BD (pnpm device:code) y POST /api/auth/device */
async function enrollDevice(ctx, origin, name = 'Capturas') {
  const { code } = JSON.parse(execFileSync('pnpm', ['-s', 'device:code', '--json', '--name', name], { cwd: ROOT, encoding: 'utf8' }))
  const res = await ctx.request.post(`${origin}/api/auth/device`, { data: { code } })
  if (!res.ok()) {
    console.error(`No se pudo autorizar el dispositivo: ${res.status()}`)
    process.exit(1)
  }
}

/** Nitro responde 503 mientras compila en frío: reintenta hasta ~30 s */
async function waitServer(ctx, origin) {
  for (let i = 0; i < 30; i++) {
    const res = await ctx.request.get(`${origin}/api/health`)
    if (res.status() !== 503) return
    await new Promise(r => setTimeout(r, 1000))
  }
}

async function loginAs(ctx, origin, namePrefix, pin) {
  const staff = (await (await ctx.request.get(`${origin}/api/auth/staff`)).json()).users ?? []
  const user = staff.find(u => u.name.startsWith(namePrefix))
  const res = await ctx.request.post(`${origin}/api/auth/login`, { data: { pin, userId: user?.id } })
  if (!res.ok()) throw new Error(`Login de ${namePrefix} falló: ${res.status()}`)
}

if (opt.flow) {
  const base = opt.base ?? 'http://localhost:3210'
  const dir = opt['out-dir'] ?? 'docs/screens/dispositivos'
  const errors = []
  const browser = await chromium.launch()
  const open = async (size = '390x844') => {
    const [w, h] = size.split('x').map(Number)
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    page.on('pageerror', e => errors.push(String(e)))
    return { ctx, page }
  }
  const shot = async (page, name) => {
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${dir}/${name}.png` })
    console.log(`OK ${dir}/${name}.png`)
  }
  const expectText = async (page, text, timeout = 15_000) => page.getByText(text, { exact: false }).first().waitFor({ timeout })
  try {
    if (opt.flow === 'dispositivos') {
      // 1. Un aparato nuevo no ve la lista: pantalla de autorizar
      const tablet = await open('390x844')
      await waitServer(tablet.ctx, base)
      await tablet.page.goto(`${base}/login`, { waitUntil: 'networkidle' })
      await expectText(tablet.page, 'Este dispositivo no está autorizado')
      await shot(tablet.page, '01-login-no-autorizado-390')

      // 2. Código errado: mensaje en español sin revelar nada
      await tablet.page.locator('#' + (await tablet.page.getByLabel('Código de autorización').getAttribute('id'))).fill('000000')
      await tablet.page.getByRole('button', { name: 'Autorizar dispositivo' }).click()
      await expectText(tablet.page, 'no existe')
      await shot(tablet.page, '02-codigo-errado-390')

      // 3. Admin (escritorio) en un aparato autorizado: lista y «Autorizar nuevo» con QR
      const admin = await open('1440x900')
      await enrollDevice(admin.ctx, base, 'Portátil admin (capturas)')
      await loginAs(admin.ctx, base, 'Andrea', '1111')
      await admin.page.goto(`${base}/admin/dispositivos`, { waitUntil: 'networkidle' })
      await expectText(admin.page, '(este)')
      await shot(admin.page, '03-admin-dispositivos')
      await admin.page.getByRole('button', { name: 'Autorizar nuevo' }).click()
      await admin.page.getByLabel('Nombre del dispositivo').fill('Tablet de la barra')
      await admin.page.getByRole('button', { name: 'Generar código' }).click()
      const codeEl = admin.page.locator('[data-demo="codigo-autorizacion"]')
      await codeEl.waitFor()
      await shot(admin.page, '04-admin-qr-y-codigo')
      const code = (await codeEl.innerText()).replace(/\D/g, '')

      // 4. El aparato escribe el código en /login y queda autorizado; el diálogo del admin se cierra solo
      await tablet.page.getByLabel('Código de autorización').fill(code)
      await shot(tablet.page, '05-codigo-escrito-390')
      await tablet.page.getByRole('button', { name: 'Autorizar dispositivo' }).click()
      await expectText(tablet.page, '¿Quién eres?')
      await shot(tablet.page, '06-autorizado-lista-390')
      await expectText(admin.page, 'quedó autorizado', 6000)
      await shot(admin.page, '07-admin-autorizado')
      await admin.page.getByRole('dialog').waitFor({ state: 'detached', timeout: 6000 })
      await shot(admin.page, '08-admin-lista-con-tablet')

      // 5. /autorizar?code=… (lo que abre el QR) en otro celular
      const phone = await open('390x844')
      await admin.page.getByRole('button', { name: 'Autorizar nuevo' }).click()
      await admin.page.getByLabel('Nombre del dispositivo').fill('Celular de Camila')
      await admin.page.getByRole('button', { name: 'Generar código' }).click()
      await codeEl.waitFor()
      const code2 = (await codeEl.innerText()).replace(/\D/g, '')
      await phone.page.goto(`${base}/autorizar?code=${code2}`)
      await expectText(phone.page, 'Dispositivo autorizado')
      await shot(phone.page, '09-autorizar-por-qr-390')
      await expectText(phone.page, '¿Quién eres?')
      await admin.page.getByRole('dialog').waitFor({ state: 'detached', timeout: 8000 })

      // 6. Teclado con el nombre grande; freno por persona en este aparato
      await tablet.page.getByRole('button', { name: /Camila/ }).first().click()
      await shot(tablet.page, '10-pin-nombre-grande-390')
      for (let i = 0; i < 5; i++) {
        for (const d of '0000') await tablet.page.locator('#pin-pad').getByRole('button', { name: d, exact: true }).click()
        await tablet.page.waitForTimeout(700)
      }
      await expectText(tablet.page, 'Demasiados intentos para Camila en este dispositivo')
      await shot(tablet.page, '11-freno-por-dispositivo-390')

      // 7. Camila entra desde su celular aunque la tablet esté frenada
      await phone.page.getByRole('button', { name: /Camila/ }).first().click()
      for (const d of '3333') await phone.page.locator('#pin-pad').getByRole('button', { name: d, exact: true }).click()
      await phone.page.waitForURL(/\/mesera/, { timeout: 15_000 })
      await phone.page.waitForLoadState('networkidle')
      await shot(phone.page, '12-camila-entra-desde-otro-390')

      // 8. El admin desbloquea a Camila
      await admin.page.goto(`${base}/admin/usuarios`, { waitUntil: 'networkidle' })
      await admin.page.getByRole('button', { name: 'Desbloquear el PIN de Camila' }).click()
      await expectText(admin.page, 'ya puede volver a intentar')
      await shot(admin.page, '13-admin-desbloquea')

      // 9. Revocar el celular: confirmación y la sesión de Camila cae
      await admin.page.goto(`${base}/admin/dispositivos`, { waitUntil: 'networkidle' })
      await admin.page.getByRole('button', { name: 'Revocar Celular de Camila' }).click()
      await expectText(admin.page, '¿Revocar «Celular de Camila»?')
      await shot(admin.page, '14-revocar-confirmacion')
      await admin.page.getByRole('button', { name: 'Revocar', exact: true }).click()
      await expectText(admin.page, 'quedó revocado')
      await admin.page.getByRole('switch').first().click().catch(() => {})
      await shot(admin.page, '15-admin-revocado')
      await phone.page.reload({ waitUntil: 'networkidle' })
      await expectText(phone.page, 'Este dispositivo no está autorizado')
      await shot(phone.page, '16-sesion-cae-tras-revocar-390')
      // Limpieza: los aparatos del recorrido (y los de capturas sueltas viejas) no quedan autorizados
      const list = await (await admin.ctx.request.get(`${base}/api/admin/devices`)).json()
      for (const d of list.filter(d => !d.revokedAt && !d.current && ['Tablet de la barra', 'Capturas'].includes(d.name))) {
        await admin.ctx.request.post(`${base}/api/admin/devices/${d.id}/revoke`, { headers: { origin: base } })
      }
    } else if (opt.flow === 'demo-auto') {
      const admin = await open('1920x1080')
      await waitServer(admin.ctx, base)
      await enrollDevice(admin.ctx, base, 'Presentador (capturas)')
      await loginAs(admin.ctx, base, 'Andrea', '1111')
      await admin.page.goto(`${base}/demo`, { waitUntil: 'load', timeout: 90_000 })
      await admin.page.waitForTimeout(4000)
      await admin.page.keyboard.press('a')
      const steps = await admin.page.locator('.demo-step-n').innerText()
      const total = Number(steps.match(/de (\d+)/)?.[1] ?? 9)
      await expectText(admin.page, `Paso ${total} de ${total}`, 180_000)
      await admin.page.getByRole('button', { name: 'Automático' }).waitFor({ timeout: 30_000 })
      await shot(admin.page, 'demo-automatico-final')
      const fiscal = await admin.page.getByText(/DEMO\d+/).count()
      console.log(`Automático llegó al paso ${total} de ${total}${fiscal ? ' con documento POS' : ''}`)
      const res = await admin.ctx.request.post(`${base}/api/demo/reset`, { headers: { origin: base } })
      console.log(`Demo reiniciada: ${res.status()}`)
    } else {
      throw new Error(`Recorrido desconocido: ${opt.flow}`)
    }
  } catch (err) {
    console.error(`FALLA: ${err.message}`)
    process.exitCode = 1
  } finally {
    // El aparato de cada navegador del recorrido se revoca por su token (sin imprimirlo)
    for (const ctx of browser.contexts()) {
      const device = (await ctx.cookies()).find(c => c.name === 'device')
      if (device) execFileSync('pnpm', ['-s', 'device:code', '--revoke'], { cwd: ROOT, env: { ...process.env, DEVICE_TOKEN: device.value }, stdio: 'ignore' })
    }
    await browser.close()
    if (errors.length) console.log(`Errores de consola (${errors.length}):\n- ${[...new Set(errors)].join('\n- ')}`)
  }
  process.exit()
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

if (opt.pin || opt.device) {
  const origin = new URL(opt.url).origin
  await waitServer(context, origin)
  await enrollDevice(context, origin)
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
// El aparato de esta corrida no queda autorizado: se revoca por su token (sin imprimirlo)
const deviceCookie = (await context.cookies()).find(c => c.name === 'device')
if (deviceCookie) execFileSync('pnpm', ['-s', 'device:code', '--revoke'], { cwd: ROOT, env: { ...process.env, DEVICE_TOKEN: deviceCookie.value }, stdio: 'ignore' })
await browser.close()

console.log(`OK ${opt.out}`)
if (consoleErrors.length) console.log(`Errores de consola (${consoleErrors.length}):\n- ${consoleErrors.join('\n- ')}`)
