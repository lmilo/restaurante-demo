// Genera las imágenes de la landing de Otra Ronda: public/landing/*.webp y la imagen OG (1200×630).
// Uso: node scripts/landing-images.mjs
// Fuentes: capturas reales de la app con datos ficticios en _producto/landing-src/ (no llevan datos de clientes).
// La imagen OG se dibuja en SVG con el logo y el titular convertidos a trazos (landing-og-paths.json,
// sacados de Archivo 800 ancho 112 con fontTools), para no depender de fuentes del sistema.
import sharp from 'sharp'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = (f) => join(root, '_producto/landing-src', f)
const out = (f) => join(root, 'public/landing', f)
const webp = { quality: 82, effort: 6 }

// Paso 1 y 3: celular de la mesera, tal cual (390×844)
await sharp(src('l-mesera-pedido.png')).webp(webp).toFile(out('mesera-pedido.webp'))
await sharp(src('l-mesera-enviado.png')).webp(webp).toFile(out('mesera-enviado.webp'))

// Paso 2: pantalla de barra recortada a lo que importa, apilada para que se lea en celular:
// el ticket M2 (con el encabezado BARRA) arriba y el all-day abajo, sobre el mismo fondo de la pantalla
const BG = { r: 11, g: 20, b: 14 }
const W = 460
const ticket = await sharp(src('l-barra.png')).extract({ left: 0, top: 16, width: W, height: 312 }).toBuffer()
const allday = await sharp(src('l-barra.png')).extract({ left: 890, top: 16, width: 370, height: 210 }).toBuffer()
await sharp({ create: { width: W, height: 312 + 12 + 210 + 8, channels: 3, background: BG } })
  .composite([
    { input: ticket, left: 0, top: 0 },
    { input: allday, left: 24, top: 312 + 12 }
  ])
  .webp(webp)
  .toFile(out('barra.webp'))

// OG 1200×630: papel, logo, titular y bajada
const paths = JSON.parse(readFileSync(join(root, 'scripts/landing-og-paths.json'), 'utf8'))
const logo = readFileSync(join(root, 'public/otra-ronda/logo.svg'), 'utf8')
const logoUri = `data:image/svg+xml;base64,${Buffer.from(logo).toString('base64')}`
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#F7F5F0"/>
  <image href="${logoUri}" x="80" y="72" width="280" height="49"/>
  <path transform="translate(80 330)" d="${paths.l1.d}" fill="#18181B"/>
  <path transform="translate(80 446)" d="${paths.l2.d}" fill="#18181B"/>
  <path transform="translate(80 534)" d="${paths.sub.d}" fill="#3F3D39"/>
</svg>`
await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(out('og.png'))
console.log('ok: public/landing/{mesera-pedido,barra,mesera-enviado}.webp, og.png')
