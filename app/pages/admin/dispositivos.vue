<script setup lang="ts">
import type { ApiResponse } from '~~/shared/types/api'

definePageMeta({ layout: false, roles: PAGE_ROLES.admin, title: 'Admin' })
useHead({ title: 'Dispositivos' })

type Device = ApiResponse<'/api/admin/devices'>[number]

const { api, toApiError } = useApi()
const toast = useToast()
const now = useNow()

const items = shallowRef<Device[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)
const showRevoked = ref(false)

async function load() {
  loadError.value = null
  try {
    const r = await api('/api/admin/devices', { toast: false })
    items.value = [...r]
  } catch (e) {
    loadError.value = toApiError(e).message
  } finally {
    loading.value = false
  }
}
onMounted(load)

// El aparato desde el que se consulta va primero; luego el orden del servidor (último uso)
const rows = computed(() => items.value.filter((d) => showRevoked.value || !d.revokedAt).sort((a, b) => Number(b.current) - Number(a.current)))
const revokedCount = computed(() => items.value.filter((d) => d.revokedAt).length)

/** «hace 3 min», «hoy 14:05», «12 oct.»: lo justo para saber si el aparato sigue en uso */
function lastUse(iso: string | null) {
  if (!iso) return 'Nunca'
  const at = new Date(iso)
  const mins = Math.floor((now.value - at.getTime()) / 60_000)
  if (mins < 1) return 'Hace un momento'
  if (mins < 60) return `Hace ${mins} min`
  const sameDay = new Date(now.value).toDateString() === at.toDateString()
  return sameDay
    ? `Hoy ${at.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}`
    : at.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: at.getFullYear() === new Date(now.value).getFullYear() ? undefined : 'numeric' })
}

const enrollOpen = ref(false)

// Renombrar
const rename = reactive<{ open: boolean; device: Device | null; name: string; error: string | null; busy: boolean }>({ open: false, device: null, name: '', error: null, busy: false })
function startRename(d: Device) {
  Object.assign(rename, { open: true, device: d, name: d.name, error: null, busy: false })
}
async function saveRename() {
  const name = rename.name.trim()
  if (!name) {
    rename.error = 'Ponle un nombre.'
    return
  }
  rename.busy = true
  try {
    await api(`/api/admin/devices/${rename.device!.id}`, { method: 'PATCH', body: { name }, toast: false })
    toast.success('Nombre guardado.')
    rename.open = false
    await load()
  } catch (e) {
    rename.error = toApiError(e).message
  } finally {
    rename.busy = false
  }
}

// Revocar
const revoke = reactive<{ open: boolean; device: Device | null; busy: boolean }>({ open: false, device: null, busy: false })
async function confirmRevoke() {
  const d = revoke.device!
  revoke.busy = true
  try {
    await api(`/api/admin/devices/${d.id}/revoke`, { method: 'POST', toast: false })
    toast.success(`${d.name} quedó revocado. Su sesión se cerró.`)
    revoke.open = false
    await load()
  } catch (e) {
    toast.error(toApiError(e).message)
  } finally {
    revoke.busy = false
  }
}
</script>

<template>
  <AdminShell
    title="Dispositivos"
    description="Solo los dispositivos autorizados muestran el equipo y piden el PIN. Autoriza cada tablet, celular o computador una vez; si se pierde o deja de usarse, revócalo."
  >
    <UiCard padding="none">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
        <UiSwitch v-model="showRevoked" :label="revokedCount ? `Ver revocados (${revokedCount})` : 'Ver revocados'" />
        <UiButton icon="plus" data-demo="autorizar-dispositivo" @click="enrollOpen = true">Autorizar nuevo</UiButton>
      </div>
      <UiBanner v-if="loadError" tone="danger" icon="circle-alert" title="No pudimos cargar los dispositivos." description="Toca para reintentar." class="m-4" @click="load" />
      <div v-else-if="loading" class="p-4"><UiSkeleton :lines="4" /></div>
      <UiEmptyState v-else-if="!rows.length" icon="monitor-smartphone" title="No hay dispositivos autorizados." description="Toca «Autorizar nuevo» y escanea el QR desde el aparato." />
      <div v-else class="relative overflow-x-auto">
        <table class="w-full min-w-[640px] text-left text-[15px]">
          <caption class="sr-only">Dispositivos autorizados del restaurante</caption>
          <thead>
            <tr class="border-b border-line-strong text-sm text-ink-muted">
              <th scope="col" class="px-4 py-2.5 font-bold">Nombre</th>
              <th scope="col" class="px-3 py-2.5 font-bold">Autorizado por</th>
              <th scope="col" class="px-3 py-2.5 font-bold">Último uso</th>
              <th scope="col" class="px-3 py-2.5 font-bold">Estado</th>
              <th scope="col" class="px-4 py-2.5"><span class="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="d in rows" :key="d.id" :class="['border-b border-line last:border-0', d.revokedAt && 'text-ink-muted']">
              <th scope="row" class="px-4 py-2.5 font-bold">
                {{ d.name }}
                <span v-if="d.current" class="ml-2 whitespace-nowrap text-sm font-normal text-ink-muted">(este)</span>
              </th>
              <td class="px-3 py-2.5">{{ d.createdBy?.name ?? 'Terminal (primer arranque)' }}</td>
              <td class="whitespace-nowrap px-3 py-2.5 tabular">{{ lastUse(d.lastSeenAt as string | null) }}</td>
              <td class="px-3 py-2.5">
                <UiStatusBadge v-if="d.revokedAt" status="neutral" icon="ban" label="Revocado" size="sm" />
                <UiStatusBadge v-else status="success" icon="shield-check" label="Activo" size="sm" />
              </td>
              <td class="whitespace-nowrap px-4 py-2 text-right">
                <UiIconButton icon="pencil" :label="`Renombrar ${d.name}`" @click="startRename(d)" />
                <UiIconButton
                  v-if="!d.revokedAt"
                  icon="ban"
                  :label="d.current ? 'No puedes revocar el dispositivo que estás usando' : `Revocar ${d.name}`"
                  :disabled="d.current"
                  data-demo="revocar-dispositivo"
                  @click="Object.assign(revoke, { open: true, device: d, busy: false })"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>

    <AuthEnrollDialog v-model:open="enrollOpen" @enrolled="load" />

    <UiDialog v-model:open="rename.open" title="Renombrar dispositivo">
      <form class="flex flex-col gap-5" novalidate @submit.prevent="saveRename">
        <UiField label="Nombre" :error="rename.error" required>
          <UiInput v-model="rename.name" maxlength="60" autocomplete="off" />
        </UiField>
        <div class="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <UiButton variant="secondary" @click="rename.open = false">Cancelar</UiButton>
          <UiButton type="submit" :loading="rename.busy" loading-text="Guardando…">Guardar</UiButton>
        </div>
      </form>
    </UiDialog>

    <UiDialog
      v-model:open="revoke.open"
      :title="`¿Revocar «${revoke.device?.name}»?`"
      description="La sesión abierta en ese dispositivo se cierra ya y no podrá mostrar el equipo ni pedir PIN. Para volver a usarlo, autorízalo con un código nuevo."
    >
      <template #footer="{ close }">
        <UiButton variant="secondary" @click="close">Cancelar</UiButton>
        <UiButton variant="danger" icon="ban" :loading="revoke.busy" loading-text="Revocando…" data-demo="confirmar-revocar" @click="confirmRevoke">Revocar</UiButton>
      </template>
    </UiDialog>
  </AdminShell>
</template>
