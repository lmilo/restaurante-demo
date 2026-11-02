<script setup lang="ts">
/**
 * Carta del cliente (QR de mesa). Pública: sin registro, sin cookies propias, sin datos personales.
 * Disponibilidad en vivo por el stream público; los agotados se ven marcados, no se ocultan.
 */
import type { PublicMenuResponse } from '~~/shared/types/api'
import { useCartaMenu } from '~/composables/carta/useCartaMenu'

type Product = PublicMenuResponse['categories'][number]['products'][number]

definePageMeta({ layout: 'public' })
const route = useRoute()
const { menu, error, stream, ready } = useCartaMenu(() => String(route.params.qrToken))
await ready
// QR inválido o mesa retirada: 404 de verdad (escáneres y cachés), con la página de error de la marca
if (error.value && (error.value.statusCode === 404 || error.value.statusCode === 400)) {
  throw createError({ statusCode: 404, statusMessage: 'Mesa no encontrada', fatal: true })
}
const brand = useTenantBrand()

useHead(() => ({ title: brand.name.value || 'Carta', meta: [{ name: 'robots', content: 'noindex' }] }))

const categories = computed(() => (menu.value?.categories ?? []).filter((c) => c.products.length))

// Scroll-spy: la categoría activa es la última cuyo título ya pasó bajo la tira de chips
const active = ref<string | null>(null)
let observer: IntersectionObserver | null = null
function observe() {
  observer?.disconnect()
  if (!import.meta.client) return
  const seen = new Set<string>()
  observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) e.isIntersecting ? seen.add(e.target.id) : seen.delete(e.target.id)
      const first = categories.value.find((c) => seen.has(`cat-${c.id}`))
      if (first) active.value = first.id
    },
    { rootMargin: '-56px 0px -65% 0px' }
  )
  for (const c of categories.value) {
    const el = document.getElementById(`cat-${c.id}`)
    if (el) observer.observe(el)
  }
}
onMounted(() => {
  active.value = categories.value[0]?.id ?? null
  observe()
})
watch(() => categories.value.map((c) => c.id).join(), () => nextTick(observe))
onBeforeUnmount(() => observer?.disconnect())

function goTo(id: string) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  document.getElementById(`cat-${id}`)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  active.value = id
}

const sheetOpen = ref(false)
const selected = ref<Product | null>(null)
function openProduct(p: Product) {
  selected.value = p
  sheetOpen.value = true
}
// El detalle abierto sigue en vivo: si el plato se agota mientras lo miras, la hoja lo refleja
const selectedLive = computed(() => {
  if (!selected.value) return null
  for (const c of menu.value?.categories ?? []) {
    const p = c.products.find((x) => x.id === selected.value!.id)
    if (p) return p
  }
  return selected.value
})
</script>

<template>
  <div>
    <UiEmptyState
      v-if="error"
      icon="qr-code"
      title="No encontramos esta mesa."
      description="Puede que el código haya cambiado. Pídele ayuda a tu mesera."
      class="pt-16"
    />

    <template v-else-if="menu">
      <header class="flex items-center justify-between gap-3 py-3">
        <UiBrandLogo class="h-11" />
        <span class="shrink-0 rounded-pill bg-surface-2 px-3 py-1 text-sm font-bold text-ink">Mesa {{ menu.table.label }}</span>
      </header>
      <!-- Kaushan solo aquí y en el logo (TOKENS.md §Tipografía) -->
      <p class="pb-3 font-script text-[34px] leading-none text-brand">¡Más que un bar!</p>

      <CartaCategoryChips v-if="categories.length > 1" :categories="categories" :active="active" @select="goTo" />

      <main aria-live="polite">
        <section v-for="(c, ci) in categories" :id="`cat-${c.id}`" :key="c.id" class="scroll-mt-[60px] pt-5" :aria-labelledby="`h-${c.id}`">
          <h2 :id="`h-${c.id}`" class="mb-1 font-display text-[32px] font-normal leading-none tracking-wide">{{ c.name }}</h2>
          <CartaProductRow v-for="(p, pi) in c.products" :key="p.id" :product="p" :eager="ci === 0 && pi < 3" @open="openProduct" />
        </section>
        <UiEmptyState v-if="!categories.length" icon="martini" title="Esta sección vuelve pronto." />
      </main>

      <footer class="mt-6 flex flex-col gap-2 text-xs leading-relaxed text-ink-muted">
        <p v-if="menu.tenant.tipsEnabled && menu.legal.tips">{{ menu.legal.tips }}</p>
        <p>{{ menu.legal.prices }}</p>
        <p v-if="menu.legal.samplePrices" class="font-bold text-ink">{{ menu.legal.samplePrices }}</p>
        <p>Si tienes alguna alergia, cuéntale a tu mesera antes de pedir.</p>
        <p class="rounded-control border border-line-strong px-3 py-2 font-bold uppercase tracking-wide text-ink">{{ menu.legal.alcohol }}</p>
        <p v-if="stream.status.value === 'offline'" class="font-bold text-warning-fg" role="status">
          Sin conexión: la disponibilidad puede no estar al día.
        </p>
      </footer>

      <CartaProductSheet v-model:open="sheetOpen" :product="selectedLive" />
    </template>

    <div v-else class="flex flex-col gap-4 pt-6" aria-busy="true">
      <UiSkeleton class="h-9 w-40" />
      <UiSkeleton v-for="n in 4" :key="n" class="h-[104px]" />
    </div>
  </div>
</template>
