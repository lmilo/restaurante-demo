<script setup lang="ts">
/**
 * Barras horizontales con el valor en la punta (platos, medios de pago, canal). Barra de 12 px,
 * extremo derecho redondeado y base recta. Cada fila lleva nombre y cifra: el valor nunca depende
 * del hover. `max` fija la escala (por defecto, el mayor valor).
 */
export interface BarItem {
  key: string
  label: string
  value: number
  display: string
  sub?: string
}

const props = defineProps<{ items: BarItem[]; max?: number; emptyTitle: string; emptyText?: string; stacked?: boolean }>()
const top = computed(() => props.max ?? Math.max(...props.items.map((i) => i.value), 1))
</script>

<template>
  <UiEmptyState v-if="!items.length || items.every((i) => i.value === 0)" icon="chart-no-axes-column" :title="emptyTitle" :description="emptyText" />
  <ul v-else class="flex flex-col">
    <li v-for="item in items" :key="item.key" class="border-b border-line py-2.5 last:border-0">
      <div v-if="stacked">
        <div class="flex items-baseline justify-between gap-3">
          <p class="min-w-0 truncate text-[15px] font-semibold" :title="item.label">{{ item.label }}<span v-if="item.sub" class="tabular ml-2 text-sm font-normal text-ink-muted">{{ item.sub }}</span></p>
          <p class="tabular shrink-0 text-[15px] font-bold">{{ item.display }}</p>
        </div>
        <div class="mt-1.5 h-3" aria-hidden="true">
          <div class="h-full rounded-r-xs" :style="{ width: `${Math.max(item.value > 0 ? 2 : 0, (item.value / top) * 100)}%`, background: 'var(--brand-2)' }" />
        </div>
      </div>
      <div v-else class="grid grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] items-center gap-x-4">
        <div class="min-w-0">
          <p class="truncate text-[15px] font-semibold" :title="item.label">{{ item.label }}</p>
          <p v-if="item.sub" class="tabular truncate text-sm text-ink-muted">{{ item.sub }}</p>
        </div>
        <div class="h-3" aria-hidden="true">
          <div class="h-full rounded-r-xs" :style="{ width: `${Math.max(item.value > 0 ? 2 : 0, (item.value / top) * 100)}%`, background: 'var(--brand-2)' }" />
        </div>
        <p class="tabular min-w-[5.5rem] text-right text-[15px] font-bold">{{ item.display }}</p>
      </div>
    </li>
  </ul>
</template>
