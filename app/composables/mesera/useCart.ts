/**
 * Pedido en construcción (borrador local) por mesa u orden. Vive en el navegador hasta que la mesera
 * pulsa "Enviar a cocina"; se guarda en sessionStorage para sobrevivir a una recarga.
 */
import type { CompReason } from '~~/shared/types'
import type { MenuProduct as ApiProduct } from '~~/shared/types/api'

/** Plato de la carta de staff (la respuesta es una unión con la pública, que no trae quickNotes) */
export type MenuProduct = ApiProduct & { quickNotes: { id: string; text: string; scope: string }[] }

export interface CartLine {
  /** UUIDv7 del ítem: viaja al servidor para que un reintento no lo duplique */
  id: string
  productId: string
  name: string
  basePrice: number
  qty: number
  seat: number | null
  /** 1 entrada, 2 fuerte (queda en espera hasta "Pedir fuertes") */
  course: 1 | 2
  modifiers: { id: string; groupId: string; name: string; priceDelta: number }[]
  quickNotes: { id: string; text: string }[]
  notes: string
  allergyNote: string
  /** Cortesía desde el pedido: se prepara igual y se cobra $ 0 */
  comp?: { reason: CompReason; note: string } | null
}

const STORAGE_KEY = 'mesera:cart'
const carts = ref<Record<string, CartLine[]>>({})
const orderNotes = ref<Record<string, string>>({})
let hydrated = false

function hydrate() {
  if (hydrated || import.meta.server) return
  hydrated = true
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as { carts: Record<string, CartLine[]>; notes: Record<string, string> }
      carts.value = parsed.carts ?? {}
      orderNotes.value = parsed.notes ?? {}
    }
  } catch {
    // Sin sessionStorage o con JSON viejo: se empieza sin carritos
  }
}

function save() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ carts: carts.value, notes: orderNotes.value }))
  } catch {
    // Sin sessionStorage el carrito vive solo en memoria
  }
}

export function lineUnitPrice(l: CartLine) {
  return l.basePrice + l.modifiers.reduce((a, m) => a + m.priceDelta, 0)
}
export function lineTotal(l: CartLine) {
  return l.comp ? 0 : lineUnitPrice(l) * l.qty
}

export function newLine(product: MenuProduct, seat: number | null): CartLine {
  return {
    id: uuidv7(),
    productId: product.id,
    name: product.name,
    basePrice: product.price,
    qty: 1,
    seat,
    course: 1,
    modifiers: [],
    quickNotes: [],
    notes: '',
    allergyNote: ''
  }
}

/** Una línea "simple" se puede fusionar con otra igual al tocar + varias veces */
function sameSimple(a: CartLine, b: CartLine) {
  return (
    a.productId === b.productId && a.seat === b.seat && a.course === b.course &&
    !a.modifiers.length && !b.modifiers.length && !a.quickNotes.length && !b.quickNotes.length &&
    !a.notes && !b.notes && !a.allergyNote && !b.allergyNote && !a.comp && !b.comp
  )
}

export function useCart(contextKey: MaybeRefOrGetter<string>) {
  hydrate()
  const lines = computed(() => carts.value[toValue(contextKey)] ?? [])
  const note = computed({
    get: () => orderNotes.value[toValue(contextKey)] ?? '',
    set: (v: string) => {
      orderNotes.value = { ...orderNotes.value, [toValue(contextKey)]: v }
      save()
    }
  })

  function set(next: CartLine[]) {
    carts.value = { ...carts.value, [toValue(contextKey)]: next }
    save()
  }

  function add(line: CartLine) {
    const existing = lines.value.find((l) => sameSimple(l, line))
    if (existing) set(lines.value.map((l) => (l === existing ? { ...l, qty: Math.min(50, l.qty + line.qty) } : l)))
    else set([...lines.value, line])
  }
  function replace(line: CartLine) {
    set(lines.value.map((l) => (l.id === line.id ? line : l)))
  }
  function setQty(id: string, qty: number) {
    if (qty < 1) return remove(id)
    set(lines.value.map((l) => (l.id === id ? { ...l, qty: Math.min(50, qty) } : l)))
  }
  function remove(id: string) {
    set(lines.value.filter((l) => l.id !== id))
  }
  function clear() {
    const next = { ...carts.value }
    delete next[toValue(contextKey)]
    carts.value = next
    const notes = { ...orderNotes.value }
    delete notes[toValue(contextKey)]
    orderNotes.value = notes
    save()
  }

  const count = computed(() => lines.value.reduce((a, l) => a + l.qty, 0))
  const total = computed(() => lines.value.reduce((a, l) => a + lineTotal(l), 0))
  const heldCount = computed(() => lines.value.filter((l) => l.course === 2).reduce((a, l) => a + l.qty, 0))

  return { lines, note, count, total, heldCount, add, replace, setQty, remove, clear }
}
