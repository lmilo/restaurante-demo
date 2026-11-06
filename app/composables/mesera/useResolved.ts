/**
 * Platos rechazados por agotado ya atendidos. El servidor no deja anular un ítem rechazado, así que
 * la app recuerda (en este celular) cuáles ya se resolvieron para no mostrar el aviso para siempre.
 * `stage` marca los que se van a cambiar; `commit` los da por resueltos cuando sale el reemplazo.
 */
const KEY = 'mesera:resolved'
const resolved = ref<string[]>([])
const staged: Record<string, string[]> = {}
let loaded = false

function load() {
  if (loaded || import.meta.server) return
  loaded = true
  try {
    resolved.value = JSON.parse(localStorage.getItem(KEY) ?? '[]')
  } catch {
    // Sin localStorage o con JSON viejo: la lista de resueltos arranca vacía
  }
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(resolved.value.slice(-200)))
  } catch {
    // Sin localStorage: lo resuelto dura hasta recargar
  }
}

export function useResolved() {
  load()
  return {
    has: (id: string) => resolved.value.includes(id),
    add(ids: string[]) {
      resolved.value = [...new Set([...resolved.value, ...ids])]
      save()
    },
    stage(orderId: string, ids: string[]) {
      staged[orderId] = ids
    },
    commit(orderId: string) {
      if (!staged[orderId]) return
      this.add(staged[orderId]!)
      delete staged[orderId]
    }
  }
}
