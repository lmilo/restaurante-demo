<script setup lang="ts">
/**
 * Fila de producto de la carta: texto a la izquierda, foto 104×104 a la derecha (o el placeholder de
 * marca si no hay foto o no carga: nunca una imagen rota). El agotado se queda
 * en su lugar (foto en gris con trama, precio tachado, "Agotado hoy"); "Quedan N" junto al precio.
 * Toda la fila abre el detalle (no hay botón de pedir: la mesera registra el pedido).
 */
import type { PublicMenuResponse } from '~~/shared/types/api'
import { allergenIcon } from '~/composables/carta/allergenIcon'

type Product = PublicMenuResponse['categories'][number]['products'][number]

const props = defineProps<{ product: Product; eager?: boolean }>()
defineEmits<{ open: [product: Product] }>()

const sold = computed(() => !props.product.available)
const label = computed(() => (sold.value ? `${props.product.name}, agotado por hoy` : undefined))
const failed = ref(false)

// El isotipo y la guirnalda de /brand/ son del kit de Comal Azul: solo los ve el bar que usa ese kit.
// Cualquier otro bar, sin foto, ve un ícono neutro sobre su propio color (nunca la marca de otro cliente).
const brand = useTenantBrand()
const comalKit = computed(() => brand.logoUrl.value?.startsWith('/brand/') ?? false)
</script>

<template>
  <button
    :data-demo="`product-${slugText(product.name)}`"
    type="button"
    :aria-label="label"
    class="flex w-full gap-3 border-b border-line py-3.5 text-left focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
    @click="$emit('open', product)"
  >
    <div class="min-w-0 flex-1">
      <p :class="['text-lg font-extrabold leading-tight', sold && 'text-ink-muted']">{{ product.name }}</p>
      <p v-if="product.description" class="mt-1 line-clamp-2 text-sm leading-snug text-ink-muted">{{ product.description }}</p>
      <div class="mt-2 flex flex-wrap items-center gap-2">
        <UiMoney :value="product.price" display :strike="sold" :class="['text-2xl leading-none tracking-wide', sold ? 'text-ink-muted' : 'text-brand']" />
        <UiStatusBadge v-if="sold" status="soldout" size="sm" />
        <UiStatusBadge v-else-if="product.portionsLeft !== null" status="portions" :count="product.portionsLeft" size="sm" />
        <UiStatusBadge v-if="product.isDaily" status="info" label="Del día" icon="chef-hat" size="sm" />
      </div>
      <ul v-if="product.allergens.length" class="mt-2 flex flex-wrap gap-1.5" aria-label="Alérgenos">
        <li v-for="a in product.allergens" :key="a"><UiStatusBadge status="allergen" :label="a.charAt(0).toUpperCase() + a.slice(1)" :icon="allergenIcon(a)" size="sm" /></li>
      </ul>
    </div>
    <div v-if="product.thumbUrl && !failed" class="relative size-[104px] shrink-0 overflow-hidden rounded-control bg-surface-2">
      <img
        :src="product.thumbUrl"
        alt=""
        width="104"
        height="104"
        :loading="eager ? 'eager' : 'lazy'"
        :fetchpriority="eager ? 'high' : 'auto'"
        decoding="async"
        :class="['size-full object-cover transition-[filter,opacity] duration-(--dur-fast)', sold && 'opacity-80 grayscale-[.55]']"
        @error="failed = true"
      />
      <span v-if="sold" class="stripe absolute inset-0" aria-hidden="true" />
    </div>
    <div v-else :class="['carta-placeholder relative flex size-[104px] shrink-0 items-center justify-center overflow-hidden rounded-control', comalKit && 'is-kit']">
      <img v-if="comalKit" src="/brand/isotipo.svg" alt="" class="size-12 opacity-60 grayscale-[.3]" width="48" height="48" />
      <Icon v-else name="lucide:utensils-crossed" class="size-9 text-ink-subtle" aria-hidden="true" />
      <span v-if="sold" class="stripe absolute inset-0" aria-hidden="true" />
    </div>
  </button>
</template>

<style scoped>
/* Sin foto: la guirnalda de la marca en tono suave, con el isotipo encima */
.carta-placeholder {
  background-color: color-mix(in oklch, var(--brand), white 93%);
  background-image: radial-gradient(circle at 50% 50%, color-mix(in oklch, var(--bulb), transparent 55%) 0 2.5px, transparent 3px);
  background-size: 16px 16px;
}
.carta-placeholder.is-kit {
  background-color: var(--selva-50);
  background-image: radial-gradient(circle at 50% 50%, color-mix(in oklch, var(--pola-500), transparent 55%) 0 2.5px, transparent 3px);
}
</style>
