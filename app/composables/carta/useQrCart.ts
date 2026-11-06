import type { QrOrderResponse } from '~~/shared/types/api'
import type { ApiError } from '~/composables/useApi'

/** Topes del servidor (server/domain/qrOrders.ts): aquí solo para avisar antes de enviar */
export const QR_CART_MAX_LINES = 20
export const QR_CART_MAX_UNITS = 20
export const QR_NOTE_MAX = 140

export interface QrCartLine {
  key: string
  productId: string
  name: string
  /** Precio de una unidad con los modificadores elegidos (el servidor lo recalcula al enviar) */
  unitPrice: number
  qty: number
  modifierIds: string[]
  modifierNames: string[]
  note: string
}

export type NewQrCartLine = Omit<QrCartLine, 'key'>

const lineKey = (l: NewQrCartLine) => [l.productId, [...l.modifierIds].sort().join(','), l.note.trim().toLowerCase()].join('|')

/**
 * Carrito del cliente en la carta del QR. Vive en sessionStorage por token de mesa: sobrevive a un
 * refresco o a bloquear el celular, y se borra al cerrar la pestaña. No hay cuenta ni cookies.
 *
 * - `submit` manda `{ items, idempotencyKey }`. Si falla, la clave se conserva: reintentar con el
 *   mismo carrito es seguro (el servidor responde lo mismo sin duplicar). Si el carrito cambia, la clave se renueva.
 */
export function useQrCart(token: string) {
  const { api, toApiError } = useApi()
  const idem = useIdempotencyKey()
  const storageKey = `carta-cart:${token}`

  const lines = ref<QrCartLine[]>([])
  const sending = ref(false)
  const error = ref<ApiError | null>(null)
  const result = ref<QrOrderResponse | null>(null)

  const units = computed(() => lines.value.reduce((n, l) => n + l.qty, 0))
  const total = computed(() => lines.value.reduce((n, l) => n + l.unitPrice * l.qty, 0))

  // sessionStorage puede faltar o lanzar (ventana privada, datos bloqueados): la carta sigue funcionando sin él
  function persist() {
    if (!import.meta.client) return
    try {
      if (lines.value.length) sessionStorage.setItem(storageKey, JSON.stringify(lines.value))
      else sessionStorage.removeItem(storageKey)
    } catch {
      // Sin sessionStorage el carrito vive solo en memoria
    }
  }
  function hydrate() {
    try {
      const raw = sessionStorage.getItem(storageKey)
      const parsed: unknown = raw ? JSON.parse(raw) : []
      if (Array.isArray(parsed)) {
        lines.value = parsed.filter(
          (l): l is QrCartLine => !!l && typeof l.productId === 'string' && typeof l.qty === 'number' && typeof l.unitPrice === 'number' && Array.isArray(l.modifierIds)
        )
      }
    } catch {
      // Sin sessionStorage o con JSON viejo: se empieza con el carrito vacío
    }
  }
  onMounted(hydrate)
  watch(
    lines,
    () => {
      persist()
      idem.renew()
      error.value = null
    },
    { deep: true }
  )

  /** `false` si el carrito ya no admite más líneas o unidades */
  function add(input: NewQrCartLine): boolean {
    const line = { ...input, note: input.note.trim() }
    const key = lineKey(line)
    if (units.value + line.qty > QR_CART_MAX_UNITS) return false
    const same = lines.value.find((l) => l.key === key)
    if (same) {
      same.qty += line.qty
      return true
    }
    if (lines.value.length >= QR_CART_MAX_LINES) return false
    lines.value = [...lines.value, { ...line, key }]
    return true
  }
  function setQty(key: string, qty: number) {
    const l = lines.value.find((x) => x.key === key)
    if (!l) return
    const room = QR_CART_MAX_UNITS - (units.value - l.qty)
    l.qty = Math.max(1, Math.min(qty, room))
  }
  function remove(key: string) {
    lines.value = lines.value.filter((l) => l.key !== key)
  }
  function clear() {
    lines.value = []
  }

  async function submit() {
    if (sending.value || !lines.value.length) return
    sending.value = true
    error.value = null
    try {
      const r = await api(`/api/public/orders/${token}`, {
        method: 'POST',
        body: {
          items: lines.value.map((l) => ({ productId: l.productId, qty: l.qty, modifierIds: l.modifierIds, note: l.note || undefined })),
          idempotencyKey: idem.key.value
        },
        toast: false
      })
      result.value = r
      clear()
    } catch (e) {
      error.value = toApiError(e)
    } finally {
      sending.value = false
    }
  }

  return { lines, units, total, sending, error, result, add, setQty, remove, clear, submit }
}
