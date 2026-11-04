<script setup lang="ts">
/**
 * Barra oculta de la TV: aparece sobre el encabezado al mover el mouse, tocar o pulsar una tecla y
 * se va sola a los 3 s. Es un overlay (no ocupa lugar), así que nunca tapa tickets.
 * Admin: «Viendo como cocina», estación, pantalla completa y «Volver al admin».
 * Cocina: estación y «Cerrar sesión» con confirmación. Dentro de un marco de /demo no se pinta.
 */
import { slugify } from '~/composables/cocina/useKitchenBoard'
import { safeFrom, useIdleVisibility, useRememberedStation } from '~/composables/cocina/useKitchenBar'

const session = useSession()
const route = useRoute()
const { api } = useApi()
const remembered = useRememberedStation()

const stations = ref<{ id: string; name: string }[]>([])
const confirmLogout = ref(false)
const loggingOut = ref(false)
const selectFocused = ref(false)
const fullscreen = ref(false)
const canFullscreen = ref(false)

const isAdmin = computed(() => session.role.value === 'admin')
const { visible } = useIdleVisibility(computed(() => confirmLogout.value || selectFocused.value))

const wanted = computed(() => {
  if (route.params.station) return String(route.params.station)
  if (typeof route.query.station === 'string') return route.query.station
  return remembered.slug.value
})
const selectedId = computed(() => {
  const w = wanted.value ? slugify(wanted.value) : null
  return stations.value.find((s) => s.id === wanted.value || (w && slugify(s.name) === w))?.id ?? ''
})
const options = computed(() => [
  ...(selectedId.value ? [] : [{ value: '', label: 'Automática' }]),
  ...stations.value.map((s) => ({ value: s.id, label: s.name }))
])

const from = computed(() => safeFrom(route.query.from))
const backTo = computed(() => from.value ?? '/dashboard')
const keepQuery = computed(() => (from.value ? { from: from.value } : {}))

function chooseStation(id: string | number | null | undefined) {
  const st = stations.value.find((s) => s.id === id)
  if (!st) return
  const slug = slugify(st.name)
  remembered.remember(slug)
  ;(document.activeElement as HTMLElement | null)?.blur()
  void navigateTo({ path: `/cocina/${slug}`, query: keepQuery.value })
}

// Una TV abierta directamente en /cocina/<estación> también la recuerda
watch(
  () => route.params.station,
  (s) => {
    if (s && import.meta.client) remembered.remember(slugify(String(s)))
  },
  { immediate: true }
)

function syncFullscreen() {
  fullscreen.value = !!document.fullscreenElement
}
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    // El navegador la rechazó (sin gesto del usuario o sin permiso): no hay nada que hacer
  }
}

async function logout() {
  loggingOut.value = true
  try {
    await session.logout()
  } finally {
    loggingOut.value = false
    confirmLogout.value = false
  }
}

onMounted(async () => {
  canFullscreen.value = !!document.fullscreenEnabled
  document.addEventListener('fullscreenchange', syncFullscreen)
  syncFullscreen()
  try {
    stations.value = (await api('/api/kitchen/stations', { toast: false })).map((s: { id: string; name: string }) => ({ id: s.id, name: s.name }))
  } catch {
    stations.value = []
  }
})
onBeforeUnmount(() => document.removeEventListener('fullscreenchange', syncFullscreen))
</script>

<template>
  <div
    :inert="!visible"
    :aria-hidden="!visible"
    :class="[
      'fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface/85 px-6 text-ink backdrop-blur-md',
      'transition-[opacity,transform] duration-(--dur-base) ease-out motion-reduce:transition-none',
      visible ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0'
    ]"
    role="toolbar"
    aria-label="Controles de la pantalla de cocina"
  >
    <p v-if="isAdmin" class="flex items-center gap-2 text-[15px] font-bold">
      <Icon name="lucide:eye" class="size-5 text-ink-muted" aria-hidden="true" />
      Viendo como cocina
    </p>
    <p v-else class="flex items-center gap-2 text-[15px] font-bold">
      <Icon name="lucide:chef-hat" class="size-5 text-ink-muted" aria-hidden="true" />
      {{ session.user.value?.name ?? 'Cocina' }}
    </p>

    <label v-if="stations.length !== 1" class="ml-auto flex items-center gap-2 text-sm font-semibold text-ink-muted">
      Estación
      <span class="w-44 [&_select]:h-10 [&_select]:text-[15px]">
        <UiSelect
          :model-value="selectedId"
          :options="options"
          aria-label="Estación"
          @update:model-value="chooseStation"
          @focus="selectFocused = true"
          @blur="selectFocused = false"
        />
      </span>
    </label>
    <span v-else class="ml-auto" aria-hidden="true" />

    <template v-if="isAdmin">
      <UiButton v-if="canFullscreen" size="sm" variant="secondary" :icon="fullscreen ? 'minimize' : 'maximize'" @click="toggleFullscreen">
        {{ fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa' }}
      </UiButton>
      <UiButton size="sm" variant="primary" icon="arrow-left" :to="backTo">Volver al admin</UiButton>
    </template>
    <UiButton v-else size="sm" variant="secondary" icon="log-out" @click="confirmLogout = true">Cerrar sesión</UiButton>

    <UiDialog v-model:open="confirmLogout" title="¿Cerrar sesión?" description="La pantalla sigue autorizada: para volver a verla, entra con tu PIN.">
      <template #footer="{ close }">
        <UiButton variant="secondary" @click="close">Cancelar</UiButton>
        <UiButton variant="danger" icon="log-out" :loading="loggingOut" @click="logout">Cerrar sesión</UiButton>
      </template>
    </UiDialog>
  </div>
</template>
