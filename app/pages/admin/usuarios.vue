<script setup lang="ts">
import { useAdmin, useAdminList, type AdminUser } from '~/composables/admin/useAdmin'

definePageMeta({ layout: false, roles: PAGE_ROLES.admin, title: 'Admin' })

const { send, toApiError } = useAdmin()
const toast = useToast()
const session = useSession()
const users = useAdminList((l) => l.users)
const showInactive = ref(false)
const rows = computed(() => users.items.value.filter((u) => showInactive.value || u.active).sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name, 'es')))
const dialog = ref(false)
const editing = ref<AdminUser | null>(null)
function edit(u: AdminUser | null) { editing.value = u; dialog.value = true }

const confirm = reactive<{ open: boolean; user: AdminUser | null; busy: boolean }>({ open: false, user: null, busy: false })
async function deactivate() {
  const u = confirm.user!
  confirm.busy = true
  try {
    await send('PATCH', `/api/admin/users/${u.id}`, { active: false })
    toast.success(`${u.name} quedó desactivado y ya no puede entrar.`)
    confirm.open = false
    await users.load()
  } catch (e) {
    const err = toApiError(e)
    toast.error(err.code === 'cannot_demote_self' ? 'No puedes desactivarte a ti mismo.' : err.message)
  } finally {
    confirm.busy = false
  }
}
// Freno de PIN por persona y dispositivo: el admin lo limpia en todos los aparatos de una vez
async function unlock(u: AdminUser) {
  try {
    await send('POST', `/api/admin/users/${u.id}/unlock`)
    toast.success(`Listo: ${u.name} ya puede volver a intentar su PIN en todos los dispositivos.`)
  } catch (e) {
    toast.error(toApiError(e).message)
  }
}
async function activate(u: AdminUser) {
  try {
    await send('PATCH', `/api/admin/users/${u.id}`, { active: true })
    await users.load()
  } catch (e) {
    toast.error(toApiError(e).message)
  }
}
</script>

<template>
  <AdminShell title="Usuarios" description="Cada persona entra con un PIN de 4 dígitos según su rol. El PIN guardado no se puede ver; si alguien lo olvida, ponle uno nuevo.">
    <UiCard padding="none">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
        <UiSwitch v-model="showInactive" label="Ver desactivados" />
        <UiButton icon="user-plus" @click="edit(null)">Nuevo usuario</UiButton>
      </div>
      <UiBanner v-if="users.error.value" tone="danger" icon="circle-alert" title="No pudimos cargar los usuarios." description="Toca para reintentar." class="m-4" @click="users.load" />
      <div v-else-if="users.loading.value" class="p-4"><UiSkeleton :lines="5" /></div>
      <UiEmptyState v-else-if="!rows.length" icon="users" title="Aún no hay usuarios." />
      <div v-else class="relative overflow-x-auto">
        <table class="w-full min-w-[560px] text-left text-[15px]">
          <caption class="sr-only">Usuarios del restaurante</caption>
          <thead><tr class="border-b border-line-strong text-sm text-ink-muted"><th scope="col" class="px-4 py-2.5 font-bold">Nombre</th><th scope="col" class="px-3 py-2.5 font-bold">Rol</th><th scope="col" class="px-3 py-2.5 font-bold">Estado</th><th scope="col" class="px-4 py-2.5"><span class="sr-only">Acciones</span></th></tr></thead>
          <tbody>
            <tr v-for="u in rows" :key="u.id" :class="['border-b border-line last:border-0', !u.active && 'text-ink-muted']">
              <th scope="row" class="px-4 py-2 font-bold">{{ u.name }}<span v-if="u.id === session.user.value?.id" class="ml-2 text-sm font-normal text-ink-muted">(tú)</span></th>
              <td class="px-3 py-2">{{ ROLE_LABEL[u.role] }}</td>
              <td class="px-3 py-2"><UiStatusBadge :status="u.active ? 'ok' : 'neutral'" :label="u.active ? 'Activo' : 'Desactivado'" size="sm" /></td>
              <td class="whitespace-nowrap px-4 py-2 text-right">
                <UiIconButton icon="pencil" :label="`Editar a ${u.name}`" variant="ghost" @click="edit(u)" />
                <UiIconButton v-if="u.active" icon="lock-open" :label="`Desbloquear el PIN de ${u.name}`" variant="ghost" @click="unlock(u)" />
                <UiIconButton v-if="u.active" icon="user-x" :label="`Desactivar a ${u.name}`" variant="ghost" :disabled="u.id === session.user.value?.id" @click="Object.assign(confirm, { open: true, user: u, busy: false })" />
                <UiIconButton v-else icon="user-check" :label="`Activar a ${u.name}`" variant="ghost" @click="activate(u)" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>
    <AdminUserDialog v-model:open="dialog" :user="editing" @saved="users.load" />
    <AdminConfirmDeactivate v-model:open="confirm.open" :title="`¿Desactivar a ${confirm.user?.name}?`" description="Ya no podrá entrar con su PIN. Sus pedidos y cobros anteriores se conservan. Puedes activarlo otra vez." :loading="confirm.busy" @confirm="deactivate" />
  </AdminShell>
</template>
