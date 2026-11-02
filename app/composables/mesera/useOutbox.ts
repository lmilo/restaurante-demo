/**
 * Cola offline de la mesera (docs/API.md §12). Cada "Enviar a cocina" es UN comando guardado en
 * IndexedDB antes de tocar la red:
 *   1. crear la orden con su id (POST /api/orders, idempotente por id)
 *   2. nota general (PATCH, si cambió)
 *   3. POST /api/orders/:id/send con los ítems (IDs UUIDv7 del cliente) y `Idempotency-Key` = id del comando
 * Cada paso se puede repetir sin duplicar: si la respuesta se pierde, el reintento recibe la guardada.
 * Reintenta al volver la conexión, al reconectar el stream y cada 8 s mientras haya pendientes.
 */
import type { SendResult } from '~~/shared/types/api'

export interface SendItem {
  id: string
  productId: string
  qty: number
  seat: number | null
  course: number
  modifierIds: string[]
  quickNoteIds: string[]
  notes?: string
  allergyNote?: string
  comp?: { reason: string; note?: string | null } | null
}

export interface OutboxCommand {
  /** UUIDv7: identifica el comando y es la Idempotency-Key del envío */
  id: string
  orderId: string
  channel: 'mesa' | 'llevar' | 'barra'
  tableId: string | null
  /** "7", "Para llevar" o el nombre de la cuenta en barra: solo para mostrar */
  label: string
  /** Cuenta en barra: nombre con que se abre (POST /api/orders) */
  tabName?: string | null
  guests: number | null
  note: string | null
  items: SendItem[]
  holdCourses: number[]
  /** itemId → nombre del plato, para avisos de rechazo sin volver a pedir la carta */
  names: Record<string, string>
  createdAt: number
  status: 'pending' | 'failed'
  attempts: number
  error?: string
}

export interface Rejection {
  key: string
  orderId: string
  tableId: string | null
  channel: OutboxCommand['channel']
  label: string
  /** `portionsLeft`: cuántas porciones quedaban cuando el servidor rechazó la línea (reason `portions_insufficient`) */
  items: { itemId: string; productId: string; name: string; reason: string; qty?: number; portionsLeft?: number | null }[]
}

const DB_NAME = 'mesera-outbox'
const STORE = 'commands'

let dbPromise: Promise<IDBDatabase | null> | null = null
function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await openDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE))
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

// Estado compartido por toda la app (una sola cola por navegador)
const commands = ref<OutboxCommand[]>([])
const rejections = ref<Rejection[]>([])
const syncing = ref(false)
let loaded = false
let running = false

async function persist(cmd: OutboxCommand) {
  await idb('readwrite', (s) => s.put(JSON.parse(JSON.stringify(cmd))))
}
async function forget(id: string) {
  await idb('readwrite', (s) => s.delete(id))
  commands.value = commands.value.filter((c) => c.id !== id)
}

export function useOutbox() {
  const { api, toApiError } = useApi()

  async function load() {
    if (loaded) return
    loaded = true
    const saved = (await idb('readonly', (s) => s.getAll())) as OutboxCommand[] | null
    const known = new Set(commands.value.map((c) => c.id))
    commands.value = [...commands.value, ...(saved ?? []).filter((c) => !known.has(c.id))].sort((a, b) => a.createdAt - b.createdAt)
  }

  async function enqueue(cmd: OutboxCommand) {
    commands.value = [...commands.value, cmd]
    await persist(cmd)
  }

  // Cada llamada va en su propia función con resultado en const (trampa de TS, docs/UI.md §6)
  async function createOrderReq(cmd: OutboxCommand) {
    const r = await api('/api/orders', {
      method: 'POST',
      body: {
        id: cmd.orderId,
        channel: cmd.channel,
        ...(cmd.tableId ? { tableId: cmd.tableId } : {}),
        ...(cmd.guests ? { guests: cmd.guests } : {}),
        ...(cmd.channel === 'barra' && cmd.tabName ? { tabName: cmd.tabName } : {})
      },
      toast: false
    })
    return r
  }
  async function noteReq(orderId: string, note: string) {
    const r = await api(`/api/orders/${orderId}`, { method: 'PATCH', body: { note }, toast: false })
    return r
  }
  async function sendReq(orderId: string, cmd: OutboxCommand) {
    const r = await api(`/api/orders/${orderId}/send`, {
      method: 'POST',
      body: { items: cmd.items, ...(cmd.holdCourses.length ? { holdCourses: cmd.holdCourses } : {}) },
      idempotencyKey: cmd.id,
      toast: false
    })
    return r
  }

  /** 'done' | 'offline' (se reintenta) | 'failed' (necesita a la mesera) */
  async function runCommand(cmd: OutboxCommand): Promise<'done' | 'offline' | 'failed'> {
    try {
      let orderId = cmd.orderId
      try {
        await createOrderReq(cmd)
      } catch (e) {
        const err = toApiError(e)
        // Otra mesera abrió la mesa mientras estábamos sin conexión: el pedido se suma a esa orden
        if (err.code === 'table_occupied' && typeof err.data.orderId === 'string') orderId = err.data.orderId
        else throw e
      }
      if (cmd.note) await noteReq(orderId, cmd.note)
      const result: SendResult = await sendReq(orderId, cmd)
      await forget(cmd.id)
      if (result.rejected.length) {
        rejections.value = [
          ...rejections.value,
          {
            key: cmd.id,
            orderId,
            tableId: cmd.tableId,
            channel: cmd.channel,
            label: cmd.label,
            items: result.rejected.map((r) => ({
              itemId: r.itemId,
              productId: r.productId,
              name: cmd.names[r.itemId] ?? 'Un producto',
              reason: r.reason,
              qty: cmd.items.find((i) => i.id === r.itemId)?.qty,
              portionsLeft: (r as { portionsLeft?: number | null }).portionsLeft
            }))
          }
        ]
      }
      return 'done'
    } catch (e) {
      const err = toApiError(e)
      cmd.attempts++
      if (err.offline || err.status >= 500 || err.status === 429) {
        await persist(cmd)
        return 'offline'
      }
      cmd.status = 'failed'
      cmd.error = err.message
      await persist(cmd)
      return 'failed'
    }
  }

  /** Procesa los pendientes en orden; se detiene al primer corte de red */
  async function flush() {
    if (import.meta.server || running) return
    await load()
    running = true
    syncing.value = true
    try {
      for (const cmd of commands.value.filter((c) => c.status === 'pending')) {
        const r = await runCommand(cmd)
        // La referencia reactiva cambió (status, attempts): refresca la lista
        commands.value = [...commands.value]
        if (r === 'offline') break
      }
    } finally {
      running = false
      syncing.value = false
    }
  }

  async function discard(id: string) {
    await forget(id)
  }

  async function retry(id: string) {
    const cmd = commands.value.find((c) => c.id === id)
    if (!cmd) return
    cmd.status = 'pending'
    cmd.error = undefined
    await persist(cmd)
    commands.value = [...commands.value]
    await flush()
  }

  function dismissRejection(key: string) {
    rejections.value = rejections.value.filter((r) => r.key !== key)
  }

  const pending = computed(() => commands.value.filter((c) => c.status === 'pending'))
  const failed = computed(() => commands.value.filter((c) => c.status === 'failed'))

  return { commands, pending, failed, rejections, syncing, load, enqueue, flush, discard, retry, dismissRejection }
}
