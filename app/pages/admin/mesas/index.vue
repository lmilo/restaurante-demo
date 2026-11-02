<script setup lang="ts">
import { useAdmin, useAdminList, type AdminTable } from '~/composables/admin/useAdmin'

definePageMeta({ layout: false, roles: PAGE_ROLES.admin, title: 'Admin' })

const { send, toApiError } = useAdmin()
const toast = useToast()
const tables = useAdminList<AdminTable>('/api/admin/tables')
const showInactive = ref(false)
const SHAPE = { square: 'Cuadrada', round: 'Redonda', rect: 'Rectangular' } as Record<string, string>

const rows = computed(() => [...tables.items.value].filter((t) => showInactive.value || t.active).sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label, 'es', { numeric: true })))
const nextSort = computed(() => Math.max(0, ...tables.items.value.map((t) => t.sort)) + 1)

const dialog = ref(false)
const editing = ref<AdminTable | null>(null)
function edit(t: AdminTable | null) { editing.value = t; dialog.value = true }

const confirm = reactive<{ open: boolean; kind: 'deactivate' | 'qr'; table: AdminTable | null; busy: boolean }>({ open: false, kind: 'deactivate', table: null, busy: false })
function ask(kind: 'deactivate' | 'qr', table: AdminTable) { Object.assign(confirm, { open: true, kind, table, busy: false }) }
async function run() {
  const t = confirm.table!
  confirm.busy = true
  try {
    if (confirm.kind === 'deactivate') await send('PATCH', `/api/admin/tables/${t.id}`, { active: false })
    else await send('POST', `/api/admin/tables/${t.id}/regenerate-qr`)
    toast.success(confirm.kind === 'deactivate' ? `Mesa ${t.label} desactivada.` : `QR nuevo para la mesa ${t.label}. Imprime el nuevo.`)
    confirm.open = false
    await tables.load()
  } catch (e) {
    toast.error(toApiError(e).message)
  } finally {
    confirm.busy = false
  }
}
async function activate(t: AdminTable) {
  try {
    await send('PATCH', `/api/admin/tables/${t.id}`, { active: true })
    await tables.load()
  } catch (e) {
    toast.error(toApiError(e).message)
  }
}
</script>

<template>
  <AdminShell title="Mesas y QR" description="Cada mesa tiene su propio QR que abre la carta. Imprime la hoja y pégala en la mesa.">
    <UiCard padding="none">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
        <UiSwitch v-model="showInactive" label="Ver desactivadas" />
        <div class="flex gap-2">
          <UiButton variant="secondary" icon="printer" to="/admin/mesas/qr">Hoja de QR para imprimir</UiButton>
          <UiButton icon="plus" @click="edit(null)">Nueva mesa</UiButton>
        </div>
      </div>
      <UiBanner v-if="tables.error.value" tone="danger" icon="circle-alert" title="No pudimos cargar las mesas." description="Toca para reintentar." class="m-4" @click="tables.load" />
      <div v-else-if="tables.loading.value" class="p-4"><UiSkeleton :lines="6" /></div>
      <UiEmptyState v-else-if="!rows.length" icon="armchair" title="Aún no hay mesas." description="Crea la primera para generar su QR." />
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[680px] text-left text-[15px]">
          <caption class="sr-only">Mesas del restaurante</caption>
          <thead><tr class="border-b border-line-strong text-sm text-ink-muted">
            <th scope="col" class="px-4 py-2.5 font-bold">Mesa</th><th scope="col" class="px-3 py-2.5 font-bold">Puestos</th><th scope="col" class="px-3 py-2.5 font-bold">Forma</th><th scope="col" class="px-3 py-2.5 font-bold">Estado</th><th scope="col" class="px-4 py-2.5"><span class="sr-only">Acciones</span></th>
          </tr></thead>
          <tbody>
            <tr v-for="t in rows" :key="t.id" :class="['border-b border-line last:border-0', !t.active && 'text-ink-muted']">
              <th scope="row" class="px-4 py-2 font-extrabold">{{ t.label }}</th>
              <td class="tabular px-3 py-2">{{ t.seats }}</td>
              <td class="px-3 py-2">{{ SHAPE[t.shape] ?? t.shape }}</td>
              <td class="px-3 py-2"><UiStatusBadge :status="t.active ? 'ok' : 'neutral'" :label="t.active ? 'Activa' : 'Inactiva'" size="sm" /></td>
              <td class="whitespace-nowrap px-4 py-2 text-right">
                <UiIconButton icon="pencil" :label="`Editar mesa ${t.label}`" variant="ghost" @click="edit(t)" />
                <UiIconButton icon="refresh-cw" :label="`Generar QR nuevo para la mesa ${t.label}`" variant="ghost" :disabled="!t.active" @click="ask('qr', t)" />
                <UiIconButton v-if="t.active" icon="eye-off" :label="`Desactivar mesa ${t.label}`" variant="ghost" @click="ask('deactivate', t)" />
                <UiIconButton v-else icon="eye" :label="`Activar mesa ${t.label}`" variant="ghost" @click="activate(t)" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>

    <AdminTableDialog v-model:open="dialog" :table="editing" :next-sort="nextSort" @saved="tables.load" />
    <AdminConfirmDeactivate
      v-model:open="confirm.open"
      :title="confirm.kind === 'qr' ? `¿Generar QR nuevo para la mesa ${confirm.table?.label}?` : `¿Desactivar la mesa ${confirm.table?.label}?`"
      :description="confirm.kind === 'qr' ? 'El QR impreso actual deja de funcionar. Tendrás que imprimir y pegar el nuevo.' : 'Deja de aparecer en el mapa de la mesera y su QR no abre la carta. Puedes activarla otra vez.'"
      :confirm-label="confirm.kind === 'qr' ? 'Generar QR nuevo' : 'Desactivar'"
      :loading="confirm.busy"
      @confirm="run"
    />
  </AdminShell>
</template>
