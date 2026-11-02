<script setup lang="ts">
/**
 * Panel «En vivo» del dashboard (solo admin): pestañas Barra y cocina, y Salón. Se refresca con el stream del
 * dashboard y los minutos corren con el reloj compartido. Los datos salen de useLive().
 */
import type { DashboardToday } from '~~/shared/types/api'
import { useLive } from '~/composables/dashboard/useLive'

const props = defineProps<{ today: DashboardToday | null }>()
const live = useLive()
const tab = ref('cocina')

defineExpose({ refresh: live.refresh, refreshSoon: live.refreshSoon })
onMounted(() => void live.refresh())

const items = computed(() => [
  { value: 'cocina', label: 'Barra y cocina', icon: 'martini', count: live.kitchenOpen.value },
  { value: 'salon', label: 'Salón', icon: 'armchair', count: live.floorAlerts.value }
])
const byProduct = computed(() => props.today?.kitchen.sentToPickupMinutes.byProduct)
const overall = computed(() => props.today?.kitchen.sentToPickupMinutes.average ?? null)
</script>

<template>
  <UiCard title="En vivo" subtitle="Lo que pasa ahora en barra, cocina y salón" as="section" aria-label="En vivo">
    <UiBanner v-if="live.failed.value" tone="warning" icon="wifi-off" title="No pudimos actualizar el panel." description="Mostramos lo último que llegó. Toca para reintentar." compact class="mb-3" @click="live.refresh" />
    <UiTabs v-model="tab" label="Vista en vivo" :items="items">
      <template #cocina>
        <DashboardLiveKitchen :stations="live.kitchen.value" :loaded="live.loaded.value" :thresholds="live.thresholds.value" :average-of="(id) => live.stationAverage(id, byProduct)" :overall="overall" />
      </template>
      <template #salon>
        <DashboardLiveFloor
          :loaded="live.loaded.value"
          :thresholds="live.thresholds.value"
          :no-send="live.noSend.value"
          :bill-waiting="live.billWaiting.value"
          :another-round="live.anotherRound.value"
          :waiters="live.waiters.value"
        />
      </template>
    </UiTabs>
  </UiCard>
</template>
