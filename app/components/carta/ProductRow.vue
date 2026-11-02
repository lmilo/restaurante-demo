<script setup lang="ts">
/**
 * Fila de plato de la carta: texto a la izquierda, foto 104×104 a la derecha. El agotado se queda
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
      <p :class="['font-display text-lg leading-tight', sold && 'text-ink-muted']">{{ product.name }}</p>
      <p v-if="product.description" class="mt-1 line-clamp-2 text-sm leading-snug text-ink-muted">{{ product.description }}</p>
      <div class="mt-2 flex flex-wrap items-center gap-2">
        <UiMoney :value="product.price" display :strike="sold" :class="['text-lg', sold ? 'text-ink-muted' : 'text-brand']" />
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
    <div v-else class="relative flex size-[104px] shrink-0 items-center justify-center overflow-hidden rounded-control bg-surface-2">
      <img src="/brand/isotipo.svg" alt="" class="size-10 opacity-20" width="40" height="40" />
      <span v-if="sold" class="stripe absolute inset-0" aria-hidden="true" />
    </div>
  </button>
</template>
