<script setup lang="ts">
/**
 * Cambio de pantalla en la barra del personal (admin: Hoy, Caja, Mesera, Cocina, Admin, Demo).
 * Solo aparece si el rol entra a 2 o más. Escritorio: fila de botones (solo icono bajo 1280 px);
 * celular: un botón que abre la lista en una hoja inferior.
 */
const session = useSession()
const route = useRoute()
const items = computed(() => surfacesFor(session.role.value, session.settings.value?.modules, session.me.value?.isDemo))
const open = ref(false)
const current = (to: string) => route.path === to || route.path.startsWith(`${to}/`)
onMounted(() => { if (session.loggedIn.value && !session.me.value) void session.loadMe().catch(() => {}) })
watch(() => route.path, () => (open.value = false))
</script>

<template>
  <template v-if="items.length > 1">
    <nav aria-label="Pantallas" class="hidden items-center gap-1 md:flex">
      <NuxtLink
        v-for="s in items"
        :key="s.to"
        :to="s.to"
        :title="s.label"
        :aria-current="current(s.to) ? 'page' : undefined"
        class="inline-flex min-h-tap items-center gap-2 rounded-control px-3 text-[15px] font-bold text-ink-muted transition-colors duration-(--dur-fast) hover:bg-surface-2 hover:text-ink focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] aria-[current=page]:bg-surface-2 aria-[current=page]:text-ink aria-[current=page]:shadow-[inset_0_-3px_0_var(--action)]"
      >
        <Icon :name="`lucide:${s.icon}`" class="size-5 shrink-0" aria-hidden="true" />
        <span class="sr-only xl:not-sr-only">{{ s.label }}</span>
      </NuxtLink>
    </nav>
    <UiIconButton class="md:hidden" icon="layout-grid" label="Cambiar de pantalla" variant="ghost" @click="open = true" />
    <UiSheet v-model:open="open" title="Cambiar de pantalla">
      <nav aria-label="Pantallas" class="grid gap-2 pb-2">
        <NuxtLink
          v-for="s in items"
          :key="s.to"
          :to="s.to"
          :aria-current="current(s.to) ? 'page' : undefined"
          class="flex min-h-tap-primary items-center gap-3 rounded-control px-4 text-[17px] font-bold shadow-[inset_0_0_0_2px_var(--line)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] aria-[current=page]:shadow-[inset_0_0_0_2px_var(--action)]"
        >
          <Icon :name="`lucide:${s.icon}`" class="size-6 shrink-0" aria-hidden="true" />
          {{ s.label }}
          <Icon v-if="current(s.to)" name="lucide:check" class="ml-auto size-5 text-action" aria-hidden="true" />
        </NuxtLink>
      </nav>
    </UiSheet>
  </template>
</template>
