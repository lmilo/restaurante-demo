#!/usr/bin/env node
/**
 * Genera las miniaturas de la carta: public/menu/*.jpg → public/menu/thumb/*.webp
 * (416 px de ancho = fila de 104 px a 4x, calidad 75). Idempotente: rehace solo
 * lo que falta o lo que cambió después de su miniatura.
 *
 *   node scripts/thumbs.mjs          # solo lo pendiente
 *   node scripts/thumbs.mjs --force  # todas
 */
import { mkdir, readdir, stat } from 'node:fs/promises'
import { join, parse } from 'node:path'
import sharp from 'sharp'

const SRC = new URL('../public/menu/', import.meta.url).pathname
const OUT = join(SRC, 'thumb')
const WIDTH = 416
const force = process.argv.includes('--force')

await mkdir(OUT, { recursive: true })
const files = (await readdir(SRC)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
let made = 0
let bytesIn = 0
let bytesOut = 0

for (const f of files) {
  const src = join(SRC, f)
  const dest = join(OUT, `${parse(f).name}.webp`)
  const srcStat = await stat(src)
  const destStat = await stat(dest).catch(() => null)
  if (!force && destStat && destStat.mtimeMs >= srcStat.mtimeMs) continue
  // Cuadrada: la fila de la carta recorta a 104×104 con object-cover
  const info = await sharp(src).resize({ width: WIDTH, height: WIDTH, fit: 'cover' }).webp({ quality: 75 }).toFile(dest)
  made++
  bytesIn += srcStat.size
  bytesOut += info.size
}

const kb = (n) => `${Math.round(n / 1024)} KB`
console.log(made ? `${made} miniaturas (${kb(bytesIn)} → ${kb(bytesOut)}) en public/menu/thumb/` : 'Miniaturas al día')
