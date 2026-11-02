<script setup lang="ts">
/** Chips de categoría fijos arriba al hacer scroll; la activa la marca el scroll-spy de la página */
const props = defineProps<{ categories: { id: string; name: string }[]; active: string | null }>()
defineEmits<{ select: [id: string] }>()

const scroller = ref<HTMLElement | null>(null)

// Mantiene el chip activo a la vista dentro de la tira sin mover la página
watch(
  () => props.active,
  (id) => {
    const box = scroller.value
    const chip = id ? box?.querySelector<HTMLElement>(`[data-chip="${CSS.escape(id)}"]`) : null
    if (!box || !chip) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    box.scrollTo({ left: chip.offsetLeft - (box.clientWidth - chip.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' })
  },
  { flush: 'post' }
)
</script>

<template>
  <nav aria-label="Categorías" class="sticky top-0 z-20 -mx-4 border-b border-line bg-bg/95 backdrop-blur-sm">
    <div ref="scroller" class="flex snap-x gap-2 overflow-x-auto px-4 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <span v-for="c in categories" :key="c.id" :data-chip="c.id" class="snap-start [&_button]:whitespace-nowrap">
        <UiChip variant="category" :pressed="active === c.id" @click="$emit('select', c.id)">{{ c.name }}</UiChip>
      </span>
    </div>
  </nav>
</template>
