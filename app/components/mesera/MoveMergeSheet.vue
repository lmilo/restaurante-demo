<script setup lang="ts">
/** Mover la orden a una mesa libre, o unir otras mesas ocupadas a esta. */
import { useMeseraContext } from '~/composables/mesera/useMesera'

const props = defineProps<{ tableId: string; tableLabel: string }>()
const mesera = useMeseraContext()
const moveOpen = defineModel<boolean>('move', { default: false })
const mergeOpen = defineModel<boolean>('merge', { default: false })
const emit = defineEmits<{ done: [] }>()

const { api, toast } = mesera
const busy = ref(false)
const selected = ref<string[]>([])
watch(mergeOpen, () => (selected.value = []))

const free = computed(() => mesera.floorTables.value.filter((t) => t.id !== props.tableId && t.state === 'libre' && !t.parentTableId))
const occupied = computed(() => mesera.floorTables.value.filter((t) => t.id !== props.tableId && t.state !== 'libre' && !t.parentTableId))

async function moveReq(toTableId: string) {
  const r = await api(`/api/tables/${props.tableId}/move`, { method: 'POST', body: { toTableId } })
  return r
}
async function mergeReq(tableIds: string[]) {
  const r = await api(`/api/tables/${props.tableId}/merge`, { method: 'POST', body: { tableIds } })
  return r
}

async function move(to: { id: string; label: string }) {
  busy.value = true
  try {
    await moveReq(to.id)
    moveOpen.value = false
    toast.success(`Pedido movido a la mesa ${to.label}`)
    emit('done')
  } catch {
    // useApi ya mostró el motivo en un aviso; el diálogo sigue abierto para reintentar
  } finally {
    busy.value = false
  }
}
async function merge() {
  busy.value = true
  try {
    await mergeReq(selected.value)
    mergeOpen.value = false
    toast.success(`Mesas unidas a la ${props.tableLabel}`)
    void mesera.loadTables()
  } catch {
    // useApi ya mostró el motivo en un aviso; el diálogo sigue abierto para reintentar
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UiSheet v-model:open="moveOpen" :title="`Mover la mesa ${tableLabel}`" description="Elige una mesa libre.">
    <UiEmptyState v-if="!free.length" icon="armchair" title="No hay mesas libres." description="Libera una o únelas." />
    <div v-else class="grid grid-cols-3 gap-3 pb-2">
      <button
        v-for="t in free"
        :key="t.id"
        type="button"
        class="min-h-[72px] rounded-card border border-line-strong bg-table-free text-[28px] font-extrabold focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] disabled:opacity-60"
        :disabled="busy"
        :aria-label="`Mover a la mesa ${t.label}`"
        @click="move(t)"
      >{{ t.label }}</button>
    </div>
  </UiSheet>

  <UiSheet v-model:open="mergeOpen" :title="`Unir a la mesa ${tableLabel}`" description="Lo pedido en las mesas que elijas pasa a esta cuenta.">
    <UiEmptyState v-if="!occupied.length" icon="armchair" title="No hay otras mesas ocupadas." />
    <div v-else class="grid grid-cols-3 gap-3 pb-2">
      <button
        v-for="t in occupied"
        :key="t.id"
        type="button"
        :aria-pressed="selected.includes(t.id)"
        :class="[
          'min-h-[72px] rounded-card border-2 text-[28px] font-extrabold focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
          selected.includes(t.id) ? 'border-action bg-action text-on-action' : 'border-line-strong bg-table-busy'
        ]"
        @click="selected = selected.includes(t.id) ? selected.filter((x) => x !== t.id) : [...selected, t.id]"
      >{{ t.label }}</button>
    </div>
    <template #footer>
      <UiButton block size="lg" icon="merge" :loading="busy" loading-text="Uniendo…" :disabled="!selected.length" @click="merge">
        {{ selected.length ? `Unir ${selected.length} ${selected.length === 1 ? 'mesa' : 'mesas'}` : 'Elige una mesa' }}
      </UiButton>
    </template>
  </UiSheet>
</template>
