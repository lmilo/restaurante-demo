<script setup lang="ts">
/**
 * Tarjeta de gráfico con vista alternativa en tabla (la tabla es la versión accesible de cada
 * gráfico: mismos números, sin depender del color ni del hover).
 *
 *   <DashboardChartCard title="Más vendidos" :head="['Producto', 'Uds.']" :rows="[['Budweiser', '9']]">…gráfico…</DashboardChartCard>
 */
const props = defineProps<{ title: string; subtitle?: string; head: string[]; rows: Array<Array<string | number>>; busy?: boolean }>()
const asTable = ref(false)
const id = useId()
</script>

<template>
  <UiCard :title="title" :subtitle="subtitle" class="flex h-full flex-col">
    <template #actions>
      <UiButton size="sm" variant="ghost" :icon="asTable ? 'chart-column' : 'table'" :aria-pressed="asTable" :aria-controls="id" @click="asTable = !asTable">
        {{ asTable ? 'Ver gráfico' : 'Ver tabla' }}
      </UiButton>
    </template>
    <div :id="id" :class="['flex-1 transition-opacity duration-(--dur-base)', busy && 'opacity-60']">
      <div v-if="asTable" class="overflow-x-auto">
        <table class="w-full text-left text-[15px]">
          <caption class="sr-only">{{ title }}</caption>
          <thead>
            <tr class="border-b border-line-strong text-sm text-ink-muted">
              <th v-for="(h, i) in props.head" :key="h" scope="col" :class="['py-2 font-bold', i > 0 && 'pl-3 text-right']">{{ h }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(r, ri) in props.rows" :key="ri" class="border-b border-line last:border-0">
              <th scope="row" class="py-2 font-semibold">{{ r[0] }}</th>
              <td v-for="(c, ci) in r.slice(1)" :key="ci" class="tabular py-2 pl-3 text-right">{{ c }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <slot v-else />
    </div>
  </UiCard>
</template>
