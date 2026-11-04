<script setup lang="ts">
/**
 * Carta del cliente, compartida por la del QR de mesa (`mode="table"`) y la pública sin mesa
 * (`mode="public"`, solo lectura: sin etiqueta de mesa). Pública: sin registro, sin cookies propias,
 * sin datos personales. Disponibilidad en vivo; los agotados se ven marcados, no se ocultan.
 */
import type { PublicMenuResponse } from '~~/shared/types/api'
import type { CartaMenu } from '~/composables/carta/useCartaMenu'

type Product = PublicMenuResponse['categories'][number]['products'][number]

const props = defineProps<{ menu: CartaMenu; mode: 'table' | 'public'; streamStatus: string }>()

const categories = computed(() => (props.menu.categories ?? []).filter((c) => c.products.length))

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
  for (const c of props.menu.categories) {
    const p = c.products.find((x) => x.id === selected.value!.id)
    if (p) return p
  }
  return selected.value
})
</script>

<template>
  <div>
    <header class="flex items-center justify-between gap-3 py-3">
      <UiBrandLogo class="h-11" />
      <span v-if="mode === 'table' && 'table' in menu" class="shrink-0 rounded-pill bg-surface-2 px-3 py-1 text-sm font-bold text-ink">Mesa {{ menu.table.label }}</span>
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
      <p>{{ mode === 'table' ? 'Si tienes alguna alergia, cuéntale a tu mesera antes de pedir.' : 'Si tienes alguna alergia, cuéntaselo al personal antes de pedir.' }}</p>
      <p class="rounded-control border border-line-strong px-3 py-2 font-bold uppercase tracking-wide text-ink">{{ menu.legal.alcohol }}</p>
      <p v-if="streamStatus === 'offline'" class="font-bold text-warning-fg" role="status">
        Sin conexión: la disponibilidad puede no estar al día.
      </p>
    </footer>

    <CartaProductSheet v-model:open="sheetOpen" :product="selectedLive" :mode="mode" />
  </div>
</template>
