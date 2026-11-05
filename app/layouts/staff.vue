<script setup lang="ts">
/**
 * Layout del personal (mesera, caja, dashboard, admin): barra con marca, título, usuario, rol,
 * indicador en línea y salir. Sin decoración: la marca va en el logo y en la acción principal.
 *
 * Uso simple:      definePageMeta({ layout: 'staff', roles: PAGE_ROLES.caja, title: 'Caja' })
 * Con acciones en la barra (p. ej. "Agotados"): la página usa `layout: false` y se envuelve:
 *   <NuxtLayout name="staff" title="Mesas">
 *     <template #actions><UiButton variant="secondary" size="sm" icon="ban">Agotados</UiButton></template>
 *     …
 *   </NuxtLayout>
 * `wide` quita el ancho máximo (dashboard, admin); por defecto el contenido va a 1440 px.
 */
const props = defineProps<{ title?: string; wide?: boolean }>()

useSurfaceRoot('staff')
const route = useRoute()
const session = useSession()
const connection = useConnection()
// Dentro de /demo la sesión es del marco: salir cerraría la del presentador
const inDemoFrame = computed(() => !!useDemoFrame().value)
const pageTitle = computed(() => props.title ?? (route.meta.title as string | undefined) ?? '')
useHead({ title: pageTitle })
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-bg">
    <a href="#contenido" class="sr-only-focusable fixed left-3 top-3 z-[70] rounded-control bg-action px-4 py-3 font-bold text-on-action">Saltar al contenido</a>
    <header class="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <div class="mx-auto flex h-16 items-center gap-3 px-4 md:px-6" :class="!wide && 'max-w-[1440px]'">
        <NuxtLink :to="session.home.value" class="flex shrink-0 items-center rounded-control focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none" aria-label="Inicio">
          <UiBrandLogo class="h-7 md:h-8" />
        </NuxtLink>
        <span v-if="pageTitle" class="hidden h-6 w-px bg-line sm:block" aria-hidden="true" />
        <h1 v-if="pageTitle" class="sr-only truncate text-lg font-extrabold sm:not-sr-only">{{ pageTitle }}</h1>
        <SharedSurfaceNav v-if="!inDemoFrame" />
        <div class="ml-auto flex items-center gap-2 md:gap-3">
          <slot name="actions" />
          <!-- Envuelto: el inline-flex propio del indicador pisaba el `hidden` heredado y salía en celular -->
          <div v-if="connection.active" class="hidden md:block"><UiOnlineIndicator v-bind="connection" variant="badge" /></div>
          <div v-if="session.user.value" class="hidden items-center gap-2 border-l border-line pl-3 md:flex">
            <div class="text-right leading-tight">
              <p class="text-[15px] font-bold">{{ session.user.value.name }}</p>
              <p class="text-xs font-semibold text-ink-muted">{{ ROLE_LABEL[session.user.value.role] }}</p>
            </div>
          </div>
          <UiIconButton v-if="session.user.value && !inDemoFrame" icon="log-out" :label="`Salir (${session.user.value.name})`" @click="session.logout()" />
        </div>
      </div>
      <!-- Reconectando: barra ámbar fina; sin conexión: aviso completo (LAYOUT.md §Indicador de conexión) -->
      <div v-if="connection.active && connection.status === 'reconnecting'" class="h-1 w-full bg-warning" role="status" aria-label="Reconectando" />
      <UiOnlineIndicator v-if="connection.active && connection.status === 'offline'" v-bind="connection" variant="banner" />
      <!-- Aviso de cuenta pausada o con pago pendiente: dentro del header sticky, siempre a la vista -->
      <div v-if="!inDemoFrame" class="mx-auto px-4 pb-2 empty:hidden md:px-6" :class="!wide && 'max-w-[1440px]'"><SharedAccountBanner /></div>
    </header>
    <main id="contenido" class="mx-auto w-full flex-1 px-4 py-4 md:px-6 md:py-6" :class="!wide && 'max-w-[1440px]'">
      <slot />
    </main>
  </div>
</template>
