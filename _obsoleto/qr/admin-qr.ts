/**
 * Generador de código QR (modo byte, corrección M, versiones 1 a 10) sin dependencias: cubre URLs
 * de hasta ~210 caracteres. Sigue ISO/IEC 18004; se verificó contra una implementación de referencia.
 */

// [bytes de corrección por bloque, bloques del grupo 1, datos por bloque g1, bloques g2, datos por bloque g2]
const EC_M: Array<[number, number, number, number, number]> = [
  [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0],
  [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]
]
const ALIGN: number[][] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]]

function gfMul(a: number, b: number): number {
  let r = 0
  for (let i = 7; i >= 0; i--) {
    r = (r << 1) ^ ((r >>> 7) * 0x11d)
    r ^= ((b >>> i) & 1) * a
  }
  return r
}

function rsRemainder(data: number[], degree: number): number[] {
  const gen: number[] = Array.from({ length: degree - 1 }, () => 0).concat([1])
  let root = 1
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < gen.length; j++) {
      gen[j] = gfMul(gen[j]!, root)
      if (j + 1 < gen.length) gen[j]! ^= gen[j + 1]!
    }
    root = gfMul(root, 2)
  }
  const res: number[] = Array.from({ length: degree }, () => 0)
  for (const b of data) {
    const factor = b ^ res.shift()!
    res.push(0)
    gen.forEach((c, i) => (res[i]! ^= gfMul(c, factor)))
  }
  return res
}

const bit = (x: number, i: number) => ((x >>> i) & 1) !== 0

function buildCodewords(bytes: number[], version: number): number[] {
  const [ecLen, n1, d1, n2, d2] = EC_M[version - 1]!
  const totalData = n1 * d1 + n2 * d2
  const bits: number[] = []
  const push = (val: number, len: number) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1) }
  push(0b0100, 4)
  push(bytes.length, version < 10 ? 8 : 16)
  bytes.forEach((b) => push(b, 8))
  push(0, Math.min(4, totalData * 8 - bits.length))
  while (bits.length % 8) bits.push(0)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2))
  for (let pad = 0xec; data.length < totalData; pad ^= 0xec ^ 0x11) data.push(pad)

  const blocks: number[][] = []
  let k = 0
  for (let i = 0; i < n1 + n2; i++) {
    const len = i < n1 ? d1 : d2
    blocks.push(data.slice(k, k + len))
    k += len
  }
  const ecs = blocks.map((b) => rsRemainder(b, ecLen))
  const out: number[] = []
  for (let i = 0; i < Math.max(d1, d2); i++) blocks.forEach((b) => i < b.length && out.push(b[i]!))
  for (let i = 0; i < ecLen; i++) ecs.forEach((e) => out.push(e[i]!))
  return out
}

function penalty(m: boolean[][]): number {
  const n = m.length
  let score = 0
  const lines = [...m, ...Array.from({ length: n }, (_, c) => m.map((row) => row[c]!))]
  const pat1 = [true, false, true, true, true, false, true, false, false, false, false]
  const pat2 = [false, false, false, false, true, false, true, true, true, false, true]
  for (const line of lines) {
    let run = 1
    for (let i = 1; i <= n; i++) {
      if (i < n && line[i] === line[i - 1]) run++
      else {
        if (run >= 5) score += 3 + (run - 5)
        run = 1
      }
    }
    for (let i = 0; i + 11 <= n; i++) {
      if (pat1.every((v, j) => line[i + j] === v)) score += 40
      if (pat2.every((v, j) => line[i + j] === v)) score += 40
    }
  }
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) {
    const v = m[r]![c]
    if (v === m[r]![c + 1] && v === m[r + 1]![c] && v === m[r + 1]![c + 1]) score += 3
  }
  const dark = m.reduce((a, row) => a + row.filter(Boolean).length, 0)
  score += 10 * Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n))
  return score
}

const MASKS: Array<(r: number, c: number) => boolean> = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
]

/** Matriz del QR: `true` = módulo oscuro */
export function qrMatrix(text: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text))
  let version = 0
  for (let v = 1; v <= 10; v++) {
    const [, n1, d1, n2, d2] = EC_M[v - 1]!
    if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= (n1 * d1 + n2 * d2) * 8) { version = v; break }
  }
  if (!version) throw new Error('Texto demasiado largo para el QR')
  const size = 17 + 4 * version
  const mod: boolean[][] = Array.from({ length: size }, () => Array.from({ length: size }, () => false))
  const fn: boolean[][] = Array.from({ length: size }, () => Array.from({ length: size }, () => false))
  const set = (x: number, y: number, dark: boolean) => { mod[y]![x] = dark; fn[y]![x] = true }

  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0) }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy))
      const x = cx + dx, y = cy + dy
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4)
    }
  }
  const pos = ALIGN[version - 1]!
  pos.forEach((px, i) => pos.forEach((py, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) return
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
  }))
  const drawFormat = (target: boolean[][], mask: number) => {
    const put = (x: number, y: number, dark: boolean) => { target[y]![x] = dark; fn[y]![x] = true }
    const data = (0 << 3) | mask // corrección M = 00
    let rem = data
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
    const bits = ((data << 10) | rem) ^ 0x5412
    for (let i = 0; i <= 5; i++) put(8, i, bit(bits, i))
    put(8, 7, bit(bits, 6)); put(8, 8, bit(bits, 7)); put(7, 8, bit(bits, 8))
    for (let i = 9; i < 15; i++) put(14 - i, 8, bit(bits, i))
    for (let i = 0; i < 8; i++) put(size - 1 - i, 8, bit(bits, i))
    for (let i = 8; i < 15; i++) put(8, size - 15 + i, bit(bits, i))
    put(8, size - 8, true)
  }
  drawFormat(mod, 0)
  if (version >= 7) {
    let rem = version
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
    const bits = (version << 12) | rem
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3), b = Math.floor(i / 3)
      set(a, b, bit(bits, i)); set(b, a, bit(bits, i))
    }
  }

  const codewords = buildCodewords(bytes, version)
  let i = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j
      const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert
      if (!fn[y]![x] && i < codewords.length * 8) {
        mod[y]![x] = bit(codewords[i >>> 3]!, 7 - (i & 7))
        i++
      }
    }
  }

  let best = mod
  let bestScore = Infinity
  for (let mask = 0; mask < 8; mask++) {
    const test = mod.map((row) => row.slice())
    drawFormat(test, mask)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y]![x] && MASKS[mask]!(y, x)) test[y]![x] = !test[y]![x]
    const s = penalty(test)
    if (s < bestScore) { bestScore = s; best = test }
  }
  return best
}

/** Los módulos oscuros como un único `path` SVG (1 unidad por módulo) */
export function qrPath(text: string): { path: string; size: number } {
  const m = qrMatrix(text)
  let d = ''
  m.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      if (!row[x]) { x++; continue }
      const start = x
      while (x < row.length && row[x]) x++
      d += `M${start} ${y}h${x - start}v1h-${x - start}z`
    }
  })
  return { path: d, size: m.length }
}
