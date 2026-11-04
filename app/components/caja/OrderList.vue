<script setup lang="ts">
/** Cuentas abiertas (mesas, barra y para llevar): "pidió cuenta" primero, en vivo por el stream */
import { useCashierState } from '~/composables/caja/useCashier'

const cashier = useCashierState()
const kitchenLabel: Record<string, string> = {
  sin_items: 'Sin productos',
  borrador: 'Borrador',
  con_borrador: 'Con borrador',
  en_cocina: 'Preparando',
  recogido: 'Recogido'
}
const payLabel: Record<string, string> = { sin_cargos: '', pendiente: '', parcial: 'Pago parcial', pagada: 'Pagada' }

function title(o: (typeof cashier.orders.value)[number]) {
  return accountLabel(o.channel, o.channel === 'barra' ? o.tabName : o.tableLabel)
}
</script>

<template>
  <UiCard as="section" padding="none" aria-label="Cuentas abiertas" class="overflow-hidden">
    <header class="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
      <h2 class="text-lg font-extrabold">Cuentas abiertas</h2>
      <span class="rounded-full bg-surface-2 px-2.5 py-0.5 text-sm font-bold" data-money>{{ cashier.orders.value.length }}</span>
    </header>

    <div v-if="cashier.ordersStatus.value === 'loading'" class="space-y-2 p-3" aria-busy="true">
      <UiSkeleton v-for="n in 3" :key="n" class="h-[76px]" rounded="card" />
    </div>
    <div v-else-if="cashier.ordersStatus.value === 'error'" class="p-4">
      <UiBanner tone="danger" icon="wifi-off" title="No pudimos cargar las cuentas" description="Revisa la conexión e intenta de nuevo." />
      <UiButton class="mt-3" variant="secondary" icon="refresh-cw" block @click="cashier.loadOrders()">Reintentar</UiButton>
    </div>
    <UiEmptyState v-else-if="!cashier.sortedOrders.value.length" icon="receipt" title="Sin cuentas por cobrar." description="Cuando la mesera pida la cuenta o abra una cuenta en barra o para llevar, aparece aquí." />
    <ul v-else class="max-h-[46dvh] divide-y divide-line overflow-y-auto lg:max-h-[calc(100dvh-26rem)] lg:min-h-48">
      <li v-for="o in cashier.sortedOrders.value" :key="o.id">
        <button
          type="button"
          class="flex w-full min-h-[76px] items-stretch gap-3 px-4 py-3 text-left transition-colors duration-(--dur-fast) hover:bg-surface-2 focus-visible:outline-none focus-visible:shadow-[inset_var(--focus-ring)]"
          :class="cashier.selectedId.value === o.id && 'bg-surface-2 shadow-[inset_4px_0_0_var(--action)]'"
          :aria-current="cashier.selectedId.value === o.id ? 'true' : undefined"
          :data-demo="o.channel === 'mesa' || o.channel === 'qr' ? `order-table-${o.tableLabel}` : o.channel === 'barra' ? `order-tab-${slugText(o.tabName ?? '')}` : `order-${o.number}`"
          @click="cashier.select(o.id)"
        >
          <span class="flex min-w-0 flex-1 flex-col justify-center gap-1">
            <span class="flex items-center gap-2">
              <Icon :name="o.channel === 'mesa' || o.channel === 'qr' ? 'lucide:armchair' : o.channel === 'barra' ? 'lucide:martini' : 'lucide:shopping-bag'" class="size-5 shrink-0 text-ink-muted" aria-hidden="true" />
              <span class="truncate text-[17px] font-extrabold">{{ title(o) }}</span>
              <span class="text-sm text-ink-muted" data-money>#{{ o.number }}</span>
            </span>
            <span class="flex flex-wrap items-center gap-1.5">
              <UiStatusBadge v-if="o.billRequestedAt" status="warning" icon="receipt" label="Pidió la cuenta" size="sm" />
              <UiStatusBadge v-else-if="cashier.isReopened(o)" status="info" icon="rotate-ccw" label="Reabierta" size="sm" />
              <UiStatusBadge v-if="payLabel[o.paymentState]" :status="o.paymentState === 'parcial' ? 'info' : 'success'" :label="payLabel[o.paymentState]" size="sm" />
              <UiStatusBadge v-if="!o.billRequestedAt && kitchenLabel[o.kitchenState]" status="neutral" :label="kitchenLabel[o.kitchenState]" size="sm" />
              <UiElapsed :start="o.billRequestedAt ?? o.openedAt" class="text-sm text-ink-muted" />
            </span>
          </span>
          <span class="flex shrink-0 flex-col items-end justify-center">
            <UiMoney :value="o.totals.balance" class="text-lg font-black" />
            <span v-if="o.totals.paid > 0" class="text-xs text-ink-muted">de <UiMoney :value="o.totals.total" /></span>
          </span>
        </button>
      </li>
    </ul>
  </UiCard>
</template>
