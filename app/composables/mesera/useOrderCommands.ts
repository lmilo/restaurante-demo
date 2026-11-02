/**
 * Acciones de pedido de la mesera: tomar pedido, armar el comando de envío (cola offline con una
 * clave por comando), enviar, cambiar un plato agotado y marcar agotados desde la carta.
 */
import type { MeseraState } from '~/composables/mesera/useMesera'
import type { MeseraNavigation } from '~/composables/mesera/useMeseraNavigation'
import type { OutboxCommand, Rejection } from '~/composables/mesera/useOutbox'
import { useOutbox } from '~/composables/mesera/useOutbox'
import { useCart, type MenuProduct } from '~/composables/mesera/useCart'
import { useResolved } from '~/composables/mesera/useResolved'

type Outbox = ReturnType<typeof useOutbox>
type Cart = ReturnType<typeof useCart>

export function useOrderCommands(mesera: MeseraState, nav: MeseraNavigation, outbox: Outbox, cart: Cart) {
  const toast = useToast()
  const resolved = useResolved()
  const { api } = mesera

  const sending = ref(false)
  const showConfirm = ref(false)
  const pendingOpen = ref(false)
  /** Comensales: opcionales, se piden en la confirmación de una mesa nueva */
  const guests = ref<number | null>(null)

  /** A la carta. La orden se abre al enviar (el comando de la cola la crea con su id) */
  function take(opts: { replace?: string } = {}) {
    nav.replaceName.value = opts.replace ?? null
    nav.navigate('menu')
  }

  function buildCommand(): OutboxCommand | null {
    const t = nav.target.value
    if (!t) return null
    const lines = cart.lines.value
    const names: Record<string, string> = {}
    for (const l of lines) names[l.id] = l.name
    return {
      id: uuidv7(),
      orderId: t.orderId,
      channel: t.channel,
      tableId: t.tableId,
      label: t.label,
      tabName: t.channel === 'barra' ? t.label : null,
      guests: guests.value,
      note: cart.note.value.trim() || null,
      items: lines.map((l) => ({
        id: l.id,
        productId: l.productId,
        qty: l.qty,
        seat: l.seat,
        course: l.course,
        modifierIds: l.modifiers.map((m) => m.id),
        quickNoteIds: l.quickNotes.map((q) => q.id),
        ...(l.notes ? { notes: l.notes } : {}),
        ...(l.allergyNote ? { allergyNote: l.allergyNote } : {}),
        ...(l.comp ? { comp: { reason: l.comp.reason, note: l.comp.note || null } } : {})
      })),
      holdCourses: lines.some((l) => l.course === 2) ? [2] : [],
      names,
      createdAt: Date.now(),
      status: 'pending',
      attempts: 0
    }
  }

  async function send() {
    const t = nav.target.value
    if (!t || !cart.lines.value.length || sending.value) return
    const cmd = buildCommand()
    if (!cmd) return
    sending.value = true
    try {
      await outbox.enqueue(cmd)
      cart.clear()
      guests.value = null
      await outbox.flush()
      const left = outbox.commands.value.find((c) => c.id === cmd.id)
      showConfirm.value = false
      const rejected = outbox.rejections.value.some((r) => r.key === cmd.id)
      if (left?.status === 'failed') {
        toast.error(left.error ?? 'No se pudo enviar el pedido.')
        pendingOpen.value = true
      } else if (!left && !rejected) {
        // Si algo se agotó, el diálogo de rechazo explica qué hacer; no se celebra el envío.
        // Sin conexión no hay toast: el aviso «Por enviar» del mapa ya lo dice
        resolved.commit(t.orderId)
        toast.success('Pedido enviado')
      }
      nav.backToMap()
    } finally {
      sending.value = false
    }
  }

  function changeFromRejection(r: Rejection) {
    outbox.dismissRejection(r.key)
    const t = r.tableId ? mesera.floorTables.value.find((x) => x.id === r.tableId) : null
    const name = r.items[0]?.name ?? undefined
    if (t) nav.setTableTarget(t)
    else {
      const channel = r.channel === 'barra' ? 'barra' : 'llevar'
      nav.target.value = { tableId: null, orderId: r.orderId, exists: true, channel, label: channel === 'barra' ? r.label : 'Para llevar' }
      nav.seat.value = ''
    }
    take({ replace: name })
  }

  async function soldOutReq(id: string, soldOut: boolean) {
    if (soldOut) {
      const r = await api(`/api/products/${id}/sold-out`, { method: 'POST' })
      return r
    }
    const r = await api(`/api/products/${id}/restock`, { method: 'POST', body: {} })
    return r
  }
  async function toggleSoldOut(p: MenuProduct) {
    const to = p.available
    await soldOutReq(p.id, to)
    toast.show({
      title: to ? `${p.name} agotado` : `${p.name} disponible otra vez`,
      action: { label: 'Deshacer', onClick: async () => void (await soldOutReq(p.id, !to)) }
    })
  }

  return { sending, showConfirm, pendingOpen, guests, take, send, changeFromRejection, toggleSoldOut }
}
