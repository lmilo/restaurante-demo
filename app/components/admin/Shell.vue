<script setup lang="ts">
import { useWelcome } from '~/composables/admin/useWelcome'
/** Estructura del admin: barra lateral de 240 px (se vuelve pestañas con scroll en pantallas angostas) + contenido */
defineProps<{ title: string; description?: string }>()
const route = useRoute()
const sections = [
  { to: '/admin', label: 'Carta', icon: 'book-open' },
  { to: '/admin/modificadores', label: 'Modificadores', icon: 'list-checks' },
  { to: '/admin/estaciones', label: 'Estaciones', icon: 'chef-hat' },
  { to: '/admin/mesas', label: 'Mesas y QR', icon: 'qr-code' },
  { to: '/admin/usuarios', label: 'Usuarios', icon: 'users' },
  { to: '/admin/dispositivos', label: 'Dispositivos', icon: 'monitor-smartphone' },
  { to: '/admin/marca', label: 'Marca', icon: 'palette' },
  { to: '/admin/ajustes', label: 'Ajustes', icon: 'settings' }
]
// La bienvenida solo aparece mientras falten pasos (se calcula una vez por sesión del navegador)
const welcome = useWelcome()
onMounted(() => welcome.load())
const visibleSections = computed(() => (welcome.pending.value ? [{ to: '/admin/bienvenida', label: `Bienvenida · ${welcome.doneCount.value} de ${welcome.total.value}`, icon: 'sparkles' }, ...sections] : sections))
const isActive = (to: string) => (to === '/admin' ? route.path === '/admin' : route.path.startsWith(to))
</script>

<template>
  <NuxtLayout name="staff" title="Admin" wide>
    <div class="mx-auto grid max-w-[1440px] grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
      <nav aria-label="Secciones del admin" class="lg:sticky lg:top-24 lg:self-start">
        <ul class="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
          <li v-for="s in visibleSections" :key="s.to" class="shrink-0">
            <NuxtLink
              :to="s.to"
              :aria-current="isActive(s.to) ? 'page' : undefined"
              :class="[
                'flex min-h-tap items-center gap-3 rounded-control px-3.5 text-[15px] font-bold focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none',
                isActive(s.to) ? 'bg-action text-on-action' : 'text-ink-muted hover:bg-surface-2 hover:text-ink'
              ]"
            >
              <Icon :name="`lucide:${s.icon}`" class="size-5" aria-hidden="true" />{{ s.label }}
            </NuxtLink>
          </li>
        </ul>
      </nav>
      <div class="min-w-0">
        <header class="mb-5">
          <h2 class="text-2xl font-extrabold">{{ title }}</h2>
          <p v-if="description" class="mt-1 max-w-[70ch] text-ink-muted">{{ description }}</p>
        </header>
        <slot />
      </div>
    </div>
  </NuxtLayout>
</template>
