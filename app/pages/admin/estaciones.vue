<script setup lang="ts">
import { useAdmin, useAdminList, adminErrorText, type Station } from '~/composables/admin/useAdmin'

definePageMeta({ layout: false, roles: PAGE_ROLES.admin, title: 'Admin' })
useHead({ title: 'Estaciones' })

const { send, toApiError } = useAdmin()
const { api } = useApi()
const toast = useToast()
const stations = useAdminList((l) => l.stations)
const prods = useAdminList((l) => l.products)
const cats = useAdminList((l) => l.categories)

const bySort = (a: Station, b: Station) => a.sort - b.sort || a.name.localeCompare(b.name, 'es')
const rows = computed(() => stations.items.value.filter((s) => s.active).sort(bySort))
const inactive = computed(() => stations.items.value.filter((s) => !s.active).sort(bySort))
const nextSort = computed(() => Math.max(0, ...stations.items.value.map((s) => s.sort)) + 1)
const productCount = (id: string) => prods.items.value.filter((p) => p.stationId === id).length
const categoryCount = (id: string) => cats.items.value.filter((c) => c.defaultStationId === id).length
const isLast = computed(() => rows.value.length <= 1)

async function reactivate(s: Station) {
  try {
    await api(`/api/admin/stations/${s.id}/reactivate`, { method: 'POST', toast: false })
    toast.success(`Estación ${s.name} reactivada.`)
    await stations.load()
  } catch (e) {
    toast.error(adminErrorText(toApiError(e)))
  }
}

// Crear y renombrar comparten diálogo
const form = reactive<{ open: boolean; station: Station | null; name: string; error: string | null; busy: boolean }>({ open: false, station: null, name: '', error: null, busy: false })
function edit(s: Station | null) {
  Object.assign(form, { open: true, station: s, name: s?.name ?? '', error: null, busy: false })
}
async function save() {
  const name = form.name.trim()
  if (!name) {
    form.error = 'Escribe el nombre de la estación.'
    return
  }
  if (name.length > 60) {
    form.error = 'Máximo 60 caracteres.'
    return
  }
  form.busy = true
  try {
    if (form.station) await send('PATCH', `/api/admin/stations/${form.station.id}`, { name })
    else await send('POST', '/api/admin/stations', { name, sort: nextSort.value })
    toast.success(form.station ? 'Estación renombrada.' : 'Estación creada.')
    form.open = false
    await stations.load()
  } catch (e) {
    form.error = adminErrorText(toApiError(e))
  } finally {
    form.busy = false
  }
}

// Reordenar: se renumera todo para no depender de que los sort sean distintos
const moving = ref(false)
async function move(i: number, dir: -1 | 1) {
  const j = i + dir
  if (moving.value || j < 0 || j >= rows.value.length) return
  const next = [...rows.value]
  ;[next[i], next[j]] = [next[j]!, next[i]!]
  moving.value = true
  try {
    for (const [idx, s] of next.entries()) {
      if (s.sort !== idx + 1) await send('PATCH', `/api/admin/stations/${s.id}`, { sort: idx + 1 })
    }
    await stations.load()
  } catch (e) {
    toast.error(toApiError(e).message)
  } finally {
    moving.value = false
  }
}

// Quitar: si tiene productos o categorías se reasignan antes. Con historia queda inactiva; sin ella se borra
const del = reactive<{ open: boolean; station: Station | null; target: string; serverUsage: boolean; error: string | null; busy: boolean }>({ open: false, station: null, target: '', serverUsage: false, error: null, busy: false })
const others = computed(() => rows.value.filter((s) => s.id !== del.station?.id))
const needsTarget = computed(() => !!del.station && (productCount(del.station.id) > 0 || categoryCount(del.station.id) > 0 || del.serverUsage))
function askDelete(s: Station) {
  Object.assign(del, { open: true, station: s, target: '', serverUsage: false, error: null, busy: false })
}
async function confirmDelete() {
  const s = del.station!
  if (needsTarget.value && !del.target) {
    del.error = 'Elige a qué estación pasan.'
    return
  }
  del.busy = true
  del.error = null
  try {
    if (needsTarget.value) await api(`/api/admin/stations/${s.id}/reassign`, { method: 'POST', body: { toStationId: del.target }, toast: false })
    const r = await api(`/api/admin/stations/${s.id}`, { method: 'DELETE', toast: false })
    toast.success(r.result === 'deactivated' ? `Estación ${s.name} desactivada. Sus pedidos pasados se conservan.` : `Estación ${s.name} borrada.`)
    del.open = false
    await Promise.all([stations.load(), prods.load(), cats.load()])
  } catch (e) {
    const err = toApiError(e)
    if (err.code === 'station_in_use') del.serverUsage = true
    del.error = adminErrorText(err)
  } finally {
    del.busy = false
  }
}
</script>

<template>
  <AdminShell
    title="Estaciones"
    description="Cada estación es una pantalla de preparación: barra, cocina u otra. Con una sola, el sistema oculta la elección de estación en la carta y en cocina."
  >
    <UiCard padding="none">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
        <p class="text-sm text-ink-muted">{{ rows.length }} {{ rows.length === 1 ? 'estación' : 'estaciones' }}</p>
        <UiButton icon="plus" @click="edit(null)">Nueva estación</UiButton>
      </div>
      <UiBanner v-if="stations.error.value" tone="danger" icon="circle-alert" title="No pudimos cargar las estaciones." description="Toca para reintentar." class="m-4" @click="stations.load" />
      <div v-else-if="stations.loading.value" class="p-4"><UiSkeleton :lines="3" /></div>
      <UiEmptyState v-else-if="!rows.length" icon="chef-hat" title="Aún no hay estaciones." description="Crea la primera para poder asignar productos." />
      <div v-else class="relative overflow-x-auto">
        <table class="w-full min-w-[560px] text-left text-[15px]">
          <caption class="sr-only">Estaciones del restaurante</caption>
          <thead>
            <tr class="border-b border-line-strong text-sm text-ink-muted">
              <th scope="col" class="px-4 py-2.5 font-bold">Nombre</th>
              <th scope="col" class="px-3 py-2.5 font-bold">Productos</th>
              <th scope="col" class="px-3 py-2.5 font-bold">Categorías</th>
              <th scope="col" class="px-4 py-2.5"><span class="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(s, i) in rows" :key="s.id" class="border-b border-line last:border-0">
              <th scope="row" class="px-4 py-2.5 font-bold">{{ s.name }}</th>
              <td class="tabular px-3 py-2.5">{{ productCount(s.id) }}</td>
              <td class="tabular px-3 py-2.5">{{ categoryCount(s.id) }}</td>
              <td class="whitespace-nowrap px-4 py-2 text-right">
                <UiIconButton icon="arrow-up" :label="`Subir ${s.name}`" variant="ghost" :disabled="i === 0 || moving" @click="move(i, -1)" />
                <UiIconButton icon="arrow-down" :label="`Bajar ${s.name}`" variant="ghost" :disabled="i === rows.length - 1 || moving" @click="move(i, 1)" />
                <UiIconButton icon="pencil" :label="`Renombrar ${s.name}`" variant="ghost" @click="edit(s)" />
                <UiIconButton
                  icon="trash-2"
                  :label="isLast ? 'No puedes quitar la última estación activa' : `Quitar ${s.name}`"
                  variant="ghost"
                  :disabled="isLast"
                  @click="askDelete(s)"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>

    <UiCard v-if="inactive.length" padding="none" class="mt-6">
      <div class="border-b border-line p-4">
        <h2 class="text-base font-bold">Inactivas</h2>
        <p class="text-sm text-ink-muted">Ya no se ofrecen en cocina ni en la carta, pero sus pedidos pasados las conservan.</p>
      </div>
      <ul>
        <li v-for="s in inactive" :key="s.id" class="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5 last:border-0">
          <span class="font-bold">{{ s.name }}</span>
          <UiButton variant="secondary" @click="reactivate(s)">Reactivar</UiButton>
        </li>
      </ul>
    </UiCard>

    <UiDialog v-model:open="form.open" :title="form.station ? 'Renombrar estación' : 'Nueva estación'">
      <form id="station-form" class="flex flex-col gap-4" novalidate @submit.prevent="save">
        <UiField label="Nombre" required :error="form.error"><UiInput v-model="form.name" maxlength="60" autocomplete="off" /></UiField>
      </form>
      <template #footer="{ close }">
        <UiButton variant="secondary" @click="close">Cancelar</UiButton>
        <UiButton type="submit" form="station-form" :loading="form.busy" loading-text="Guardando…">Guardar</UiButton>
      </template>
    </UiDialog>

    <UiDialog
      v-model:open="del.open"
      :title="`¿Quitar la estación ${del.station?.name}?`"
      :description="needsTarget ? 'Tiene productos o categorías. Pásalos a otra estación antes de quitarla; los pedidos pasados no cambian.' : 'Si ya tuvo pedidos, queda inactiva y puedes reactivarla. Si nunca los tuvo, se borra y no se puede deshacer.'"
    >
      <div v-if="needsTarget" class="flex flex-col gap-4">
        <p v-if="del.station" class="text-sm text-ink-muted">{{ productCount(del.station.id) }} productos y {{ categoryCount(del.station.id) }} categorías se pasan a la estación que elijas.</p>
        <UiField label="Pasar a" required :error="del.error">
          <UiSelect v-model="del.target" placeholder="Elige una estación" :options="others.map((o) => ({ value: o.id, label: o.name }))" />
        </UiField>
      </div>
      <UiBanner v-else-if="del.error" tone="danger" icon="circle-alert" :title="del.error" compact />
      <template #footer="{ close }">
        <UiButton variant="secondary" @click="close">Cancelar</UiButton>
        <UiButton variant="danger" :loading="del.busy" loading-text="Quitando…" @click="confirmDelete">{{ needsTarget ? 'Reasignar y quitar' : 'Quitar' }}</UiButton>
      </template>
    </UiDialog>
  </AdminShell>
</template>
