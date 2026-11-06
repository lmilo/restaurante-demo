<script setup lang="ts">
import { useAdmin, useAdminList, type AdminProduct, type Category, type ModifierGroup, type Station } from '~/composables/admin/useAdmin'

definePageMeta({ layout: false, roles: PAGE_ROLES.admin, title: 'Admin' })

const { send, toApiError } = useAdmin()
const toast = useToast()
const cats = useAdminList((l) => l.categories)
const prods = useAdminList((l) => l.products)
const stations = useAdminList((l) => l.stations)
const groups = useAdminList((l) => l.modifierGroups)

const selected = ref<string | 'all'>('all')
const showInactive = ref(false)
const query = ref('')
const loading = computed(() => cats.loading.value || prods.loading.value)
const error = computed(() => cats.error.value || prods.error.value)
const reload = () => Promise.all([cats.load(), prods.load()])

const sortedCats = computed(() => [...cats.items.value].sort((a, b) => a.sort - b.sort))
const visibleCats = computed(() => sortedCats.value.filter((c) => showInactive.value || c.active))
const catName = (id: string) => cats.items.value.find((c) => c.id === id)?.name ?? '—'
// Solo las activas se ofrecen y cuentan; el nombre de una inactiva se sigue resolviendo en la tabla
const activeStations = computed(() => stations.items.value.filter((s) => s.active))
const singleStation = computed(() => activeStations.value.length === 1)
const stationName = (id: string | null, catId: string) => {
  const sid = id ?? cats.items.value.find((c) => c.id === catId)?.defaultStationId
  return stations.items.value.find((s) => s.id === sid)?.name ?? 'Sin estación'
}
const TAX_LABEL = { INC8: 'INC 8 %', IVA19: 'IVA 19 %', EXCL: 'Excluido' }
const norm = foldText

const rows = computed(() =>
  prods.items.value
    .filter((p) => selected.value === 'all' || p.categoryId === selected.value)
    .filter((p) => showInactive.value || p.isAvailable)
    .filter((p) => !query.value || norm(p.name).includes(norm(query.value)))
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))
)
const countByCat = (id: string) => prods.items.value.filter((p) => p.categoryId === id && (showInactive.value || p.isAvailable)).length

// Producto: panel lateral
const sheetOpen = ref(false)
const editing = ref<AdminProduct | null>(null)
function openProduct(p: AdminProduct | null) {
  editing.value = p
  sheetOpen.value = true
}

// Importar carta desde CSV
const importOpen = ref(false)

// Categoría: diálogo
const catOpen = ref(false)
const catEditing = ref<Category | null>(null)
function openCat(c: Category | null) {
  catEditing.value = c
  catOpen.value = true
}
async function move(c: Category, dir: -1 | 1) {
  const list = sortedCats.value
  const i = list.findIndex((x) => x.id === c.id)
  const other = list[i + dir]
  if (!other) return
  try {
    // Si empatan en `sort`, se reasigna por posición para que el intercambio sí cambie el orden
    const a = dir === -1 ? other.sort : c.sort
    const b = dir === -1 ? c.sort : other.sort
    const [first, second] = a === b ? [Math.max(0, b - 1), b + 1] : [a, b]
    await Promise.all([
      send('PATCH', `/api/admin/categories/${c.id}`, { sort: dir === -1 ? first : second }),
      send('PATCH', `/api/admin/categories/${other.id}`, { sort: dir === -1 ? second : first })
    ])
    await cats.load()
  } catch (e) {
    toast.error(toApiError(e).message)
  }
}

// Desactivar / reactivar con confirmación
const confirm = reactive<{ open: boolean; kind: 'product' | 'category'; id: string; name: string; busy: boolean }>({ open: false, kind: 'product', id: '', name: '', busy: false })
function askDeactivate(kind: 'product' | 'category', id: string, name: string) {
  Object.assign(confirm, { open: true, kind, id, name, busy: false })
}
async function doDeactivate() {
  confirm.busy = true
  try {
    if (confirm.kind === 'product') await send('PATCH', `/api/admin/products/${confirm.id}`, { isAvailable: false })
    else await send('PATCH', `/api/admin/categories/${confirm.id}`, { active: false })
    toast.success(`${confirm.name} quedó desactivado.`)
    confirm.open = false
    await reload()
  } catch (e) {
    toast.error(toApiError(e).message)
  } finally {
    confirm.busy = false
  }
}
async function reactivate(kind: 'product' | 'category', id: string) {
  try {
    await send('PATCH', kind === 'product' ? `/api/admin/products/${id}` : `/api/admin/categories/${id}`, kind === 'product' ? { isAvailable: true } : { active: true })
    await reload()
  } catch (e) {
    toast.error(toApiError(e).message)
  }
}
function onToggle(p: AdminProduct, on: boolean) {
  if (on) reactivate('product', p.id)
  else askDeactivate('product', p.id, p.name)
}
</script>

<template>
  <AdminShell title="Carta" description="Categorías y productos. Nada se borra: lo que retiras queda desactivado y puedes volver a activarlo.">
    <UiBanner v-if="error" tone="danger" icon="circle-alert" title="No pudimos cargar la carta." description="Toca para reintentar." @click="reload" />
    <div v-else class="grid gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
      <UiCard title="Categorías" padding="sm">
        <template #actions><UiButton size="sm" variant="secondary" icon="plus" @click="openCat(null)">Nueva</UiButton></template>
        <UiSkeleton v-if="loading" :lines="5" />
        <ul v-else class="flex flex-col gap-0.5">
          <li>
            <button type="button" :aria-pressed="selected === 'all'" :class="['flex min-h-tap w-full items-center justify-between rounded-control px-3 text-left text-[15px] font-bold', selected === 'all' ? 'bg-surface-2' : 'hover:bg-surface-2']" @click="selected = 'all'">
              Todos <span class="tabular text-sm text-ink-muted">{{ prods.items.value.filter((p) => showInactive || p.isAvailable).length }}</span>
            </button>
          </li>
          <li v-for="(c, i) in visibleCats" :key="c.id" class="flex items-center gap-1">
            <button type="button" :aria-pressed="selected === c.id" :class="['flex min-h-tap min-w-0 flex-1 items-center justify-between gap-2 rounded-control px-3 text-left text-[15px] font-semibold', selected === c.id ? 'bg-surface-2 font-bold' : 'hover:bg-surface-2', !c.active && 'text-ink-muted']" @click="selected = c.id">
              <span class="truncate">{{ c.name }}</span>
              <UiStatusBadge v-if="!c.active" status="neutral" label="Inactiva" size="sm" />
              <span v-else class="tabular text-sm text-ink-muted">{{ countByCat(c.id) }}</span>
            </button>
            <UiIconButton icon="chevron-up" label="Subir categoría" size="md" variant="ghost" :disabled="i === 0" @click="move(c, -1)" />
            <UiIconButton icon="chevron-down" label="Bajar categoría" size="md" variant="ghost" :disabled="i === visibleCats.length - 1" @click="move(c, 1)" />
          </li>
        </ul>
        <div v-if="selected !== 'all' && cats.items.value.find((c) => c.id === selected)" class="mt-3 flex gap-2 border-t border-line pt-3">
          <UiButton size="sm" variant="secondary" icon="pencil" @click="openCat(cats.items.value.find((c) => c.id === selected)!)">Editar</UiButton>
          <UiButton v-if="cats.items.value.find((c) => c.id === selected)!.active" size="sm" variant="ghost" icon="eye-off" @click="askDeactivate('category', selected, catName(selected))">Desactivar</UiButton>
          <UiButton v-else size="sm" variant="ghost" icon="eye" @click="reactivate('category', selected)">Activar</UiButton>
        </div>
      </UiCard>

      <UiCard padding="none">
        <div class="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div class="min-w-56 flex-1"><UiInput v-model="query" icon="search" placeholder="Buscar producto" aria-label="Buscar producto" /></div>
          <UiSwitch v-model="showInactive" label="Ver desactivados" />
          <UiButton variant="secondary" icon="file-up" @click="importOpen = true">Importar desde CSV</UiButton>
          <UiButton icon="plus" @click="openProduct(null)">Nuevo producto</UiButton>
        </div>
        <div v-if="loading" class="p-4"><UiSkeleton :lines="6" /></div>
        <UiEmptyState v-else-if="!rows.length" icon="book-open" :title="prods.items.value.length ? 'Ningún producto coincide.' : 'Tu carta está vacía.'" :description="prods.items.value.length ? 'Cambia el filtro o la búsqueda.' : 'Crea el primer plato para que aparezca en la carta.'" />
        <div v-else class="relative overflow-x-auto">
          <table class="w-full min-w-[640px] text-left text-[15px]">
            <caption class="sr-only">Platos de la carta</caption>
            <thead>
              <tr class="border-b border-line-strong text-sm text-ink-muted">
                <th scope="col" class="px-4 py-2.5 font-bold">Plato</th>
                <th scope="col" class="px-3 py-2.5 text-right font-bold">Precio</th>
                <th v-if="!singleStation" scope="col" class="px-3 py-2.5 font-bold">Estación</th>
                <th scope="col" class="hidden px-3 py-2.5 font-bold 2xl:table-cell">Impuesto</th>
                <th scope="col" class="px-3 py-2.5 font-bold">Porciones</th>
                <th scope="col" class="px-4 py-2.5 font-bold">Activo</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in rows" :key="p.id" :class="['border-b border-line last:border-0', !p.isAvailable && 'text-ink-muted']">
                <td class="px-4 py-2">
                  <button type="button" class="flex min-h-tap w-full items-center gap-3 rounded-control text-left focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none" :aria-label="`Editar ${p.name}`" @click="openProduct(p)">
                    <span class="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-control bg-surface-2">
                      <img v-if="p.imageUrl" :src="thumbUrl(p.imageUrl) ?? p.imageUrl" alt="" class="size-full object-cover" loading="lazy" >
                      <Icon v-else name="lucide:utensils-crossed" class="size-5 text-ink-subtle" aria-hidden="true" />
                    </span>
                    <span class="min-w-0">
                      <span class="block truncate font-bold text-ink">{{ p.name }}</span>
                      <span class="block truncate text-sm text-ink-muted">{{ catName(p.categoryId) }}</span>
                    </span>
                  </button>
                </td>
                <td class="px-3 py-2 text-right"><UiMoney :value="p.price" class="font-bold" /></td>
                <td v-if="!singleStation" class="px-3 py-2">{{ stationName(p.stationId, p.categoryId) }}</td>
                <td class="hidden px-3 py-2 2xl:table-cell">{{ TAX_LABEL[p.taxCode] }}</td>
                <td class="tabular px-3 py-2">{{ p.portionsLeft == null ? 'Sin límite' : `Quedan ${p.portionsLeft}` }}</td>
                <td class="px-4 py-2"><UiSwitch :model-value="p.isAvailable" :label="`Activo: ${p.name}`" hide-label @update:model-value="(v: boolean) => onToggle(p, v)" /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </UiCard>
    </div>

    <AdminProductSheet v-model:open="sheetOpen" :product="editing" :categories="cats.items.value" :stations="activeStations" :groups="groups.items.value" :default-category-id="selected === 'all' ? null : selected" @saved="reload" />
    <AdminMenuImportSheet v-model:open="importOpen" @imported="reload" />
    <AdminCategoryDialog v-model:open="catOpen" :category="catEditing" :stations="activeStations" :next-sort="(sortedCats.at(-1)?.sort ?? 0) + 1" @saved="cats.load" />
    <AdminConfirmDeactivate v-model:open="confirm.open" :title="`¿Desactivar ${confirm.name}?`" :description="confirm.kind === 'product' ? 'Deja de aparecer en la carta y en la app de la mesera. Las órdenes anteriores no cambian y puedes activarlo otra vez.' : 'Sus platos dejan de mostrarse en la carta. Puedes activarla otra vez.'" :loading="confirm.busy" @confirm="doDeactivate" />
  </AdminShell>
</template>
