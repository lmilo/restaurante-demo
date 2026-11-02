<script setup lang="ts">
/**
 * Carta para tomar el pedido (LAYOUT.md §Toma de pedido): búsqueda sin tildes desde 2 letras,
 * categorías, filas de 56 px con [+] de 48. Tocar `+` suma (o abre la hoja si hay modificador
 * obligatorio); tocar el nombre abre la hoja; mantener presionado abre el menú corto.
 */
import type { MenuResponse } from '~~/shared/types/api'
import type { MenuProduct } from '~/composables/mesera/useCart'

const props = defineProps<{ menu: MenuResponse | null; inCart: Record<string, number> }>()
const emit = defineEmits<{ add: [p: MenuProduct]; open: [p: MenuProduct]; hold: [p: MenuProduct] }>()

const toast = useToast()
const query = ref('')
const category = ref<string>('all')

function fold(text: string) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

const searching = computed(() => query.value.trim().length >= 2)
const rows = computed(() => {
  const cats = props.menu?.categories ?? []
  if (searching.value) {
    const q = fold(query.value.trim())
    return cats.flatMap((c) => c.products.filter((p) => fold(p.name).includes(q) || fold(c.name).includes(q)).map((p) => ({ p: p as MenuProduct, cat: c.name })))
  }
  return cats.filter((c) => category.value === 'all' || c.id === category.value).flatMap((c) => c.products.map((p) => ({ p: p as MenuProduct, cat: c.name })))
})

const required = (p: MenuProduct) => p.modifierGroups.some((g) => g.minSelect >= 1)

let timer: ReturnType<typeof setTimeout> | null = null
let longPressed = false
function down(p: MenuProduct) {
  longPressed = false
  timer = setTimeout(() => {
    longPressed = true
    emit('hold', p)
  }, 550)
}
function up() {
  if (timer) clearTimeout(timer)
  timer = null
}
function tapName(p: MenuProduct) {
  if (longPressed) return (longPressed = false)
  if (!p.available) return toast.show({ title: `${p.name}: se agotó hoy.`, variant: 'neutral', icon: 'ban' })
  emit('open', p)
}
function tapAdd(p: MenuProduct) {
  if (!p.available) return
  if (required(p)) emit('open', p)
  else emit('add', p)
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <UiInput v-model="query" icon="search" type="search" placeholder="Buscar plato (2 letras)" aria-label="Buscar plato" autocomplete="off" />
    <div v-show="!searching" class="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Categorías">
      <UiChip variant="category" :pressed="category === 'all'" @click="category = 'all'">Todo</UiChip>
      <UiChip v-for="c in menu?.categories ?? []" :key="c.id" variant="category" :pressed="category === c.id" @click="category = c.id">{{ c.name }}</UiChip>
    </div>

    <div v-if="!menu" class="flex flex-col gap-2"><UiSkeleton v-for="n in 6" :key="n" class="h-14" /></div>
    <UiEmptyState v-else-if="!rows.length" icon="search" title="No hay platos con ese nombre." description="Prueba con otras letras o cambia de categoría." />
    <ul v-else class="divide-y divide-line" role="list">
      <li
        v-for="{ p } in rows"
        :key="p.id"
        class="flex min-h-14 items-center gap-2 py-1.5"
      >
        <button
          type="button"
          class="flex min-h-14 min-w-0 flex-1 flex-col items-start justify-center gap-0.5 rounded-control text-left select-none focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
          :aria-disabled="!p.available"
          @pointerdown="down(p)"
          @pointerup="up"
          @pointerleave="up"
          @pointercancel="up"
          @contextmenu.prevent
          @click="tapName(p)"
        >
          <span :class="['w-full truncate text-[17px] font-bold', !p.available && 'text-ink-muted line-through decoration-2']">{{ p.name }}</span>
          <span class="flex flex-wrap items-center gap-2">
            <UiStatusBadge v-if="!p.available" status="soldout" size="sm" />
            <UiStatusBadge v-else-if="p.portionsLeft !== null" status="portions" :count="p.portionsLeft" size="sm" />
            <UiStatusBadge v-if="p.isDaily" status="info" label="Del día" icon="chef-hat" size="sm" />
            <span v-if="inCart[p.id]" class="inline-flex items-center gap-1 text-sm font-extrabold text-action">
              <Icon name="lucide:check" class="size-4" aria-hidden="true" />{{ inCart[p.id] }} en el pedido
            </span>
          </span>
        </button>
        <UiMoney :value="p.price" :class="['shrink-0 text-[16px] font-bold', !p.available && 'text-ink-muted']" />
        <UiIconButton
          v-if="p.available"
          icon="plus"
          :label="required(p) ? `Elegir opciones de ${p.name}` : `Agregar ${p.name}`"
          variant="primary"
          @click="tapAdd(p)"
        />
        <span v-else class="size-12 shrink-0" aria-hidden="true" />
      </li>
    </ul>
  </div>
</template>
