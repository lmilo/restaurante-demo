import type { BillResponse, CashSessionResponse, OpenOrderSummary, OrderView } from '~~/shared/types/api'

export type SessionSummary = NonNullable<CashSessionResponse['session']>
export type DocumentRow = { id: string; orderId: string; number: string; status: string; total: number | null; issuedAt: string }

/**
 * Estado de la pantalla de caja: turno, cuentas abiertas y la cuenta seleccionada.
 * Una instancia por página; los componentes la reciben por provide/inject (`useCashierState`).
 */
export function createCashier() {
  const { api } = useApi()
  const toast = useToast()

  const session = ref<SessionSummary | null>(null)
  const sessionLoaded = ref(false)
  const orders = ref<OpenOrderSummary[]>([])
  const ordersStatus = ref<'loading' | 'ready' | 'error'>('loading')
  const selectedId = ref<string | null>(null)
  const order = ref<OrderView | null>(null)
  const bill = ref<BillResponse | null>(null)
  const detailStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const documents = ref<DocumentRow[]>([])
  const documentsStatus = ref<'loading' | 'ready' | 'error'>('loading')
  const lastClosed = ref<SessionSummary | null>(null)
  /** Cuentas que la mesera reabrió al agregar platos (order.bill_reopened); se limpia al pedir la cuenta otra vez */
  const reopened = ref<Set<string>>(new Set())
  const isReopened = (o: { id: string; billRequestedAt: string | null }) => reopened.value.has(o.id) && !o.billRequestedAt
  /** Por qué se reabrió: unir mesas no es «agregar platos», el aviso debe decirlo bien */
  const reopenedByMerge = ref<Set<string>>(new Set())
  const wasMerged = (id: string) => reopenedByMerge.value.has(id)

  /** order.bill_reopened: avisa con el nombre de la cuenta (antes de que el refresco cambie la lista) */
  function noteReopened(orderId: string | null, trigger?: unknown) {
    if (!orderId) return
    reopened.value = new Set([...reopened.value, orderId])
    const merged = trigger === 'merged'
    reopenedByMerge.value = new Set(merged ? [...reopenedByMerge.value, orderId] : [...reopenedByMerge.value].filter((x) => x !== orderId))
    const o = orders.value.find((x) => x.id === orderId)
    const who = o ? accountLabel(o.channel, o.channel === 'barra' ? o.tabName : o.tableLabel, o.number) : 'Una cuenta'
    toast.warning(`${who} se reabrió: ${merged ? 'se unieron mesas y el total cambió.' : 'la mesera agregó productos.'}`, { description: 'Revisa el total; la mesera volverá a pedir la cuenta.' })
  }

  async function fetchSession() {
    const r = await api('/api/cashier/session', { toast: false })
    return r
  }
  async function fetchOrders() {
    const r = await api('/api/cashier/orders', { toast: false })
    return r
  }
  async function fetchBill(id: string) {
    const r = await api(`/api/orders/${id}/bill`, { toast: false })
    return r
  }
  async function fetchDocuments() {
    const sessionId = session.value?.id
    const r = await api('/api/fiscal/documents', { query: { limit: 100, ...(sessionId ? { sessionId } : {}) }, toast: false })
    return r
  }

  async function loadSession() {
    const r = await fetchSession()
    session.value = r.session
    sessionLoaded.value = true
  }

  /** Sale de la cuenta seleccionada sin dejar la copia vieja pintada (saldo y filas de pago huérfanos) */
  function clearSelection() {
    selectedId.value = null
    order.value = null
    bill.value = null
    detailStatus.value = 'idle'
  }

  async function loadOrders() {
    try {
      const r = await fetchOrders()
      orders.value = r
      ordersStatus.value = 'ready'
      if (selectedId.value && !r.some((o) => o.id === selectedId.value)) {
        clearSelection()
        toast.info('Esa cuenta ya se cobró o se anuló desde otro equipo.')
      }
    } catch {
      ordersStatus.value = ordersStatus.value === 'ready' ? 'ready' : 'error'
    }
  }

  async function loadDetail(silent = false) {
    const id = selectedId.value
    if (!id) {
      order.value = null
      bill.value = null
      detailStatus.value = 'idle'
      return
    }
    if (!silent) detailStatus.value = 'loading'
    try {
      const b = await fetchBill(id)
      if (selectedId.value !== id) return
      bill.value = b
      order.value = b.order
      detailStatus.value = 'ready'
    } catch {
      if (selectedId.value === id) detailStatus.value = 'error'
    }
  }

  async function loadDocuments() {
    try {
      documents.value = await fetchDocuments()
      documentsStatus.value = 'ready'
    } catch {
      documentsStatus.value = documentsStatus.value === 'ready' ? 'ready' : 'error'
    }
  }

  /** Documentos del turno abierto (la API ya los filtra por `sessionId`) */
  const shiftDocuments = computed(() => documents.value)

  async function refreshAll() {
    // Los documentos se filtran por el turno: primero hay que saber cuál está abierto
    await Promise.all([loadSession().then(loadDocuments), loadOrders(), loadDetail(true)])
    // Cobrada o anulada desde otro equipo: no se queda en pantalla con un saldo que ya no existe
    if (selectedId.value && order.value && order.value.status !== 'open') {
      toast.info(`${accountLabel(order.value.channel, order.value.channel === 'barra' ? order.value.tabName : order.value.tableLabel, order.value.number)} ya quedó ${order.value.status === 'closed' ? 'cobrada' : 'anulada'}.`)
      await select(null)
    }
  }

  function select(id: string | null) {
    selectedId.value = id
    return loadDetail()
  }

  /** Cuentas con "pidió cuenta" primero (la más antigua arriba), luego por apertura */
  const sortedOrders = computed(() =>
    [...orders.value].sort((a, b) => {
      if (!!a.billRequestedAt !== !!b.billRequestedAt) return a.billRequestedAt ? -1 : 1
      const ta = Date.parse(a.billRequestedAt ?? a.openedAt)
      const tb = Date.parse(b.billRequestedAt ?? b.openedAt)
      return ta - tb
    })
  )

  async function openShift(openingFloat: number) {
    const r = await api('/api/cashier/session/open', { method: 'POST', body: { openingFloat } })
    session.value = r
    lastClosed.value = null
    await refreshAll()
  }
  async function addMovement(type: 'in' | 'out', amount: number, reason: string) {
    const r = await api('/api/cashier/session/movements', { method: 'POST', body: { type, amount, reason }, toast: false })
    session.value = r
  }
  async function closeShift(countedCash: number, notes?: string) {
    const r = await api('/api/cashier/session/close', { method: 'POST', body: { countedCash, ...(notes ? { notes } : {}) } })
    lastClosed.value = r
    session.value = null
    await Promise.all([loadOrders(), loadDocuments()])
    return r
  }

  async function fetchDocument(id: string) {
    const r = await api(`/api/fiscal/documents/${id}`)
    return r
  }

  return {
    session, sessionLoaded, orders, ordersStatus, sortedOrders, selectedId, order, bill, detailStatus,
    documents, documentsStatus, shiftDocuments, lastClosed,
    reopened, isReopened, wasMerged, noteReopened, clearSelection, loadSession, loadOrders, loadDetail, loadDocuments, refreshAll, select, openShift, addMovement, closeShift, fetchDocument
  }
}

export type Cashier = ReturnType<typeof createCashier>
const KEY: InjectionKey<Cashier> = Symbol('cashier')
export function provideCashier(c: Cashier) {
  provide(KEY, c)
}
export function useCashierState(): Cashier {
  const c = inject(KEY)
  if (!c) throw new Error('useCashierState fuera de la página de caja')
  return c
}
