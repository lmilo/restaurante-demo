<script setup lang="ts">
import { useAdmin, useAdminList, type AdminProduct, type Category, type Modifier, type ModifierGroup, type QuickNote } from '~/composables/admin/useAdmin'

definePageMeta({ layout: false, roles: PAGE_ROLES.admin, title: 'Admin' })

const { send, toApiError } = useAdmin()
const toast = useToast()
const tab = ref('groups')
const groups = useAdminList<ModifierGroup>('/api/admin/modifier-groups')
const notes = useAdminList<QuickNote>('/api/admin/quick-notes')
const cats = useAdminList<Category>('/api/admin/categories')
const prods = useAdminList<AdminProduct>('/api/admin/products')
const money = formatMoney

const groupOpen = ref(false)
const groupEditing = ref<ModifierGroup | null>(null)
const modOpen = ref(false)
const modEditing = ref<Modifier | null>(null)
const modGroup = ref<ModifierGroup | null>(null)
const noteOpen = ref(false)
const noteEditing = ref<QuickNote | null>(null)

function editGroup(g: ModifierGroup | null) { groupEditing.value = g; groupOpen.value = true }
function editMod(g: ModifierGroup, m: Modifier | null) { modGroup.value = g; modEditing.value = m; modOpen.value = true }
function editNote(n: QuickNote | null) { noteEditing.value = n; noteOpen.value = true }

const confirm = reactive<{ open: boolean; what: 'group' | 'mod' | 'note'; id: string; name: string; busy: boolean }>({ open: false, what: 'mod', id: '', name: '', busy: false })
const URLS = { group: '/api/admin/modifier-groups', mod: '/api/admin/modifiers', note: '/api/admin/quick-notes' }
function ask(what: 'group' | 'mod' | 'note', id: string, name: string) { Object.assign(confirm, { open: true, what, id, name, busy: false }) }
async function setActive(what: 'group' | 'mod' | 'note', id: string, active: boolean) {
  try {
    await send('PATCH', `${URLS[what]}/${id}`, { active })
    await Promise.all([groups.load(), notes.load()])
    return true
  } catch (e) {
    toast.error(toApiError(e).message)
    return false
  }
}
async function doDeactivate() {
  confirm.busy = true
  if (await setActive(confirm.what, confirm.id, false)) {
    toast.success(`${confirm.name} quedó desactivado.`)
    confirm.open = false
  }
  confirm.busy = false
}
const scopeText = (n: QuickNote) =>
  n.scope === 'global' ? 'Toda la carta' : n.scope === 'category' ? `Categoría: ${cats.items.value.find((c) => c.id === n.categoryId)?.name ?? '—'}` : `Plato: ${prods.items.value.find((p) => p.id === n.productId)?.name ?? '—'}`
const sortedGroups = computed(() => [...groups.items.value].sort((a, b) => a.sort - b.sort))
</script>

<template>
  <AdminShell title="Modificadores y notas" description="Opciones que la mesera elige por plato (término, salsa, extras) y notas rápidas de un toque.">
    <UiTabs v-model="tab" label="Modificadores o notas rápidas" :items="[{ value: 'groups', label: 'Grupos de modificadores', count: groups.items.value.length }, { value: 'notes', label: 'Notas rápidas', count: notes.items.value.length }]">
      <template #groups>
        <div class="mt-4 flex justify-end"><UiButton icon="plus" @click="editGroup(null)">Nuevo grupo</UiButton></div>
        <UiBanner v-if="groups.error.value" tone="danger" icon="circle-alert" title="No pudimos cargar los grupos." description="Toca para reintentar." class="mt-4" @click="groups.load" />
        <div v-else-if="groups.loading.value" class="mt-4 grid gap-4 md:grid-cols-2"><UiSkeleton v-for="n in 4" :key="n" class="block h-40" rounded="card" /></div>
        <UiEmptyState v-else-if="!sortedGroups.length" icon="list-checks" title="Aún no hay grupos." description="Crea uno, por ejemplo «Término de la carne»." />
        <div v-else class="mt-4 grid gap-4 md:grid-cols-2">
          <UiCard v-for="g in sortedGroups" :key="g.id" :title="g.name" :subtitle="`Elige de ${g.minSelect} a ${g.maxSelect}${g.minSelect > 0 ? ' · obligatorio' : ' · opcional'}`" :class="!g.active && 'opacity-70'">
            <template #actions>
              <UiStatusBadge v-if="!g.active" status="neutral" label="Inactivo" size="sm" />
              <UiIconButton icon="pencil" :label="`Editar grupo ${g.name}`" variant="ghost" @click="editGroup(g)" />
              <UiIconButton v-if="g.active" icon="eye-off" :label="`Desactivar grupo ${g.name}`" variant="ghost" @click="ask('group', g.id, g.name)" />
              <UiIconButton v-else icon="eye" :label="`Activar grupo ${g.name}`" variant="ghost" @click="setActive('group', g.id, true)" />
            </template>
            <ul>
              <li v-for="m in [...g.modifiers].sort((a, b) => a.sort - b.sort)" :key="m.id" :class="['flex items-center justify-between gap-2 border-b border-line py-1 text-[15px] last:border-0', !m.active && 'text-ink-muted']">
                <span class="min-w-0 truncate">{{ m.name }}<span v-if="!m.active" class="ml-2 text-sm">(inactiva)</span></span>
                <span class="flex items-center gap-1">
                  <span class="tabular text-sm text-ink-muted">{{ m.priceDelta ? `+ ${money(m.priceDelta)}` : 'Sin costo' }}</span>
                  <UiIconButton icon="pencil" :label="`Editar opción ${m.name}`" variant="ghost" @click="editMod(g, m)" />
                  <UiIconButton v-if="m.active" icon="eye-off" :label="`Desactivar opción ${m.name}`" variant="ghost" @click="ask('mod', m.id, m.name)" />
                  <UiIconButton v-else icon="eye" :label="`Activar opción ${m.name}`" variant="ghost" @click="setActive('mod', m.id, true)" />
                </span>
              </li>
            </ul>
            <UiButton class="mt-2" size="sm" variant="secondary" icon="plus" @click="editMod(g, null)">Agregar opción</UiButton>
          </UiCard>
        </div>
      </template>

      <template #notes>
        <div class="mt-4 flex justify-end"><UiButton icon="plus" @click="editNote(null)">Nueva nota</UiButton></div>
        <UiBanner v-if="notes.error.value" tone="danger" icon="circle-alert" title="No pudimos cargar las notas." description="Toca para reintentar." class="mt-4" @click="notes.load" />
        <UiEmptyState v-else-if="!notes.loading.value && !notes.items.value.length" icon="message-square-text" title="Aún no hay notas rápidas." description="Crea «Sin cebolla» o «Bien cocido» para tomarlas con un toque." />
        <UiCard v-else padding="none" class="mt-4 overflow-x-auto">
          <table class="w-full min-w-[560px] text-left text-[15px]">
            <caption class="sr-only">Notas rápidas</caption>
            <thead><tr class="border-b border-line-strong text-sm text-ink-muted"><th scope="col" class="px-4 py-2.5 font-bold">Nota</th><th scope="col" class="px-3 py-2.5 font-bold">Aparece en</th><th scope="col" class="px-3 py-2.5 font-bold">Estado</th><th scope="col" class="px-4 py-2.5"><span class="sr-only">Acciones</span></th></tr></thead>
            <tbody>
              <tr v-for="n in notes.items.value" :key="n.id" :class="['border-b border-line last:border-0', !n.active && 'text-ink-muted']">
                <td class="px-4 py-2 font-bold">{{ n.text }}</td>
                <td class="px-3 py-2">{{ scopeText(n) }}</td>
                <td class="px-3 py-2"><UiStatusBadge :status="n.active ? 'ok' : 'neutral'" :label="n.active ? 'Activa' : 'Inactiva'" size="sm" /></td>
                <td class="px-4 py-2 text-right">
                  <UiIconButton icon="pencil" :label="`Editar nota ${n.text}`" variant="ghost" @click="editNote(n)" />
                  <UiIconButton v-if="n.active" icon="eye-off" :label="`Desactivar nota ${n.text}`" variant="ghost" @click="ask('note', n.id, n.text)" />
                  <UiIconButton v-else icon="eye" :label="`Activar nota ${n.text}`" variant="ghost" @click="setActive('note', n.id, true)" />
                </td>
              </tr>
            </tbody>
          </table>
        </UiCard>
      </template>
    </UiTabs>

    <AdminGroupDialog v-model:open="groupOpen" :group="groupEditing" @saved="groups.load" />
    <AdminModifierDialog v-model:open="modOpen" :group-id="modGroup?.id ?? ''" :group-name="modGroup?.name ?? ''" :modifier="modEditing" @saved="groups.load" />
    <AdminQuickNoteDialog v-model:open="noteOpen" :note="noteEditing" :categories="cats.items.value" :products="prods.items.value" @saved="notes.load" />
    <AdminConfirmDeactivate v-model:open="confirm.open" :title="`¿Desactivar ${confirm.name}?`" description="Deja de ofrecerse en los pedidos nuevos. Las órdenes anteriores no cambian y puedes activarlo otra vez." :loading="confirm.busy" @confirm="doDeactivate" />
  </AdminShell>
</template>
