<script setup lang="ts">
/**
 * Pestañas o segmentado (flechas para moverse, roles ARIA de tablist). Cada pestaña se rellena
 * con un slot del mismo nombre que su `value`. Sin slots, sirve como segmentado puro (v-model).
 *
 *   <UiTabs v-model="mode" variant="segmented" label="Forma de cobro"
 *           :items="[{ value: 'full', label: 'Por orden' }, { value: 'seat', label: 'Por puesto' }]">
 *     <template #full>…</template>
 *     <template #seat>…</template>
 *   </UiTabs>
 */
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'

export interface TabItem {
  value: string
  label: string
  icon?: string
  count?: number
  disabled?: boolean
}

withDefaults(defineProps<{ items: TabItem[]; label: string; variant?: 'segmented' | 'underline'; block?: boolean }>(), {
  variant: 'underline'
})
const model = defineModel<string>({ required: true })
</script>

<template>
  <TabsRoot v-model="model" activation-mode="automatic">
    <TabsList
      :aria-label="label"
      :class="[
        variant === 'segmented'
          ? 'inline-flex gap-1 rounded-control bg-surface-2 p-1'
          : 'flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--line)]',
        block && 'flex w-full'
      ]"
    >
      <TabsTrigger
        v-for="item in items"
        :key="item.value"
        :value="item.value"
        :disabled="item.disabled"
        :data-demo="`tab-${item.value}`"
        :class="[
          'inline-flex min-h-tap shrink-0 items-center justify-center gap-2 px-4 text-[15px] font-bold whitespace-nowrap',
          'transition-[background-color,color,box-shadow] duration-(--dur-fast) ease-out',
          'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-60',
          block && 'flex-1',
          variant === 'segmented'
            ? 'rounded-[calc(var(--control-radius)-2px)] text-ink-muted hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-sm'
            : 'border-b-[3px] border-transparent text-ink-muted hover:text-ink data-[state=active]:border-action data-[state=active]:text-ink'
        ]"
      >
        <Icon v-if="item.icon" :name="`lucide:${item.icon}`" class="size-5" aria-hidden="true" />
        {{ item.label }}
        <span v-if="item.count !== undefined" class="tabular rounded-pill bg-surface-2 px-2 py-0.5 text-xs font-black text-ink">{{ item.count }}</span>
      </TabsTrigger>
    </TabsList>
    <template v-for="item in items" :key="item.value">
      <TabsContent v-if="$slots[item.value]" :value="item.value" class="pt-4 focus-visible:outline-none">
        <slot :name="item.value" />
      </TabsContent>
    </template>
  </TabsRoot>
</template>
