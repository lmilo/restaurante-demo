<script setup lang="ts">
/** Detalle del producto: foto grande, descripción completa, alérgenos y opciones informativas. Sin pedir. */
import type { PublicMenuResponse } from '~~/shared/types/api'
import { allergenIcon } from '~/composables/carta/allergenIcon'

type Product = PublicMenuResponse['categories'][number]['products'][number]

const props = defineProps<{ product: Product | null; mode: 'table' | 'public' }>()
const open = defineModel<boolean>('open', { default: false })
// Se conserva el último plato para que la hoja no quede vacía mientras anima el cierre
const shown = ref<Product | null>(props.product)
watch(
  () => props.product,
  (p) => p && (shown.value = p)
)
const sold = computed(() => shown.value && !shown.value.available)
// Una foto que no carga (clon sin las fotos del local) no deja un hueco roto: se oculta
const failed = ref<string | null>(null)
const closeLabel = 'Cerrar'
</script>

<template>
  <UiSheet v-model:open="open" :title="shown?.name ?? ''" :description="sold ? 'Agotado hoy' : undefined">
    <div v-if="shown" class="flex flex-col gap-4">
      <div v-if="shown.imageUrl && failed !== shown.imageUrl" class="relative aspect-[16/10] w-full overflow-hidden rounded-card bg-surface-2">
        <img :src="shown.imageUrl" alt="" width="780" height="488" decoding="async" :class="['size-full object-cover', sold && 'opacity-80 grayscale-[.55]']" @error="failed = shown.imageUrl" />
        <span v-if="sold" class="stripe absolute inset-0" aria-hidden="true" />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <UiMoney :value="shown.price" display :strike="!!sold" :class="['text-3xl leading-none tracking-wide', sold ? 'text-ink-muted' : 'text-brand']" />
        <UiStatusBadge v-if="sold" status="soldout" />
        <UiStatusBadge v-else-if="shown.portionsLeft !== null" status="portions" :count="shown.portionsLeft" />
        <UiStatusBadge v-if="shown.isDaily" status="info" label="Del día" icon="chef-hat" />
      </div>
      <p v-if="shown.description" class="text-[15px] leading-relaxed text-ink">{{ shown.description }}</p>
      <section v-if="shown.allergens.length" aria-label="Alérgenos">
        <h3 class="caps mb-1.5 text-xs text-ink-muted">Contiene</h3>
        <ul class="flex flex-wrap gap-1.5">
          <li v-for="a in shown.allergens" :key="a"><UiStatusBadge status="allergen" :label="a.charAt(0).toUpperCase() + a.slice(1)" :icon="allergenIcon(a)" /></li>
        </ul>
      </section>
      <section v-for="g in shown.modifierGroups" :key="g.id" :aria-label="g.name">
        <h3 class="caps mb-1 text-xs text-ink-muted">{{ g.name }}{{ g.minSelect > 0 ? '' : ' · opcional' }}</h3>
        <p class="text-sm text-ink">
          <template v-for="(m, n) in g.modifiers" :key="m.id">
            {{ n ? ' · ' : '' }}{{ m.name }}<template v-if="m.priceDelta"> (+<UiMoney :value="m.priceDelta" />)</template>
          </template>
        </p>
      </section>
      <p class="text-sm text-ink-muted">{{ mode === 'table' ? 'Para pedir, avísale a tu mesera.' : 'Pídelo en el local.' }}</p>
    </div>
    <template #footer>
      <UiButton block size="lg" variant="secondary" @click="open = false">{{ closeLabel }}</UiButton>
    </template>
  </UiSheet>
</template>
