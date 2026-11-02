import type { DomainEvent } from '~~/shared/types'
import type { PublicMenuResponse } from '~~/shared/types/api'
import { useStream } from '~/composables/useStream'

type Product = PublicMenuResponse['categories'][number]['products'][number]

interface AvailabilityPatch {
  id: string
  available: boolean
  unavailableReason: Product['unavailableReason']
  portionsLeft: number | null
}

/**
 * Carta pública en vivo. El servidor sí tiene stream público (`/api/public/stream/:qrToken`, canal
 * `menu`), así que no hay polling: cada `product.availability_changed` trae el estado nuevo de los
 * productos y se aplica directo; `menu.updated` (cambió la carta) y la reconexión vuelven a pedirla.
 */
export function useCartaMenu(qrToken: MaybeRefOrGetter<string>) {
  const { api } = useApi()
  const brand = useTenantBrand()

  async function load() {
    const r = await api(`/api/public/menu/${toValue(qrToken)}`, { toast: false })
    return r
  }
  const asyncMenu = useAsyncData(`carta-${toValue(qrToken)}`, load)
  const { data: menu, error, refresh } = asyncMenu

  watch(
    () => menu.value?.tenant.brand,
    (b) => b && brand.setBrand(b),
    { immediate: true }
  )

  function applyAvailability(patches: AvailabilityPatch[]) {
    const m = menu.value
    if (!m) return
    const byId = new Map(patches.map((p) => [p.id, p]))
    menu.value = {
      ...m,
      categories: m.categories.map((c) => ({
        ...c,
        products: c.products.map((p) => {
          const patch = byId.get(p.id)
          return patch ? { ...p, available: patch.available, unavailableReason: patch.unavailableReason, portionsLeft: patch.portionsLeft } : p
        })
      }))
    }
  }

  let ready = false
  const stream = useStream([], {
    url: `/api/public/stream/${toValue(qrToken)}`,
    onReady: () => {
      // La primera conexión ya tiene la carta del SSR; las siguientes recuperan lo perdido
      if (ready) void refresh()
      ready = true
    },
    onEvent: (e: DomainEvent) => {
      if (e.type === 'product.availability_changed') applyAvailability((e.payload.products ?? []) as AvailabilityPatch[])
      else if (e.type === 'menu.updated') void refresh()
    },
    // Con un QR inválido (404) no hay carta que mantener viva: el stream no se abre ni reintenta
    immediate: false
  })
  onMounted(() => {
    if (menu.value) stream.connect()
    else watch(menu, (m) => m && stream.connect(), { once: true })
  })

  /** Se espera en SSR para decidir el código HTTP: un QR inválido responde 404 real, no 200 con un mensaje */
  return { menu, error, refresh, stream, ready: asyncMenu.then(() => undefined) }
}
