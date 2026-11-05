<script setup lang="ts">
/**
 * Página de error de toda la app (reemplaza el 404 por defecto de Nuxt, en inglés y sin marca).
 * Dos registros, como el resto del sistema (BRAND.md §Concepto):
 * - Personal: sobria, con una salida útil al inicio de su rol (homeFor) o al login sin sesión.
 * - Cliente (/carta/...): crema, sin enlaces al sistema; solo dice qué hacer con el QR.
 * Nuxt monta esta página en lugar de app.vue, así que aquí no hay layout ni toaster.
 */
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()

const route = useRoute()
const { user, loggedIn } = useUserSession()
const brand = useTenantBrand()
// app.vue no se monta con un error: la marca se pide aquí si todavía no está
if (!brand.name.value) await brand.refresh()

const isCarta = computed(() => route.path.startsWith('/carta'))
useSurfaceRoot(isCarta.value ? 'carta' : 'staff')

const status = computed(() => props.error.statusCode ?? 500)
const copy = computed(() => {
  if (isCarta.value && status.value === 404) {
    return { title: 'No encontramos esta mesa.', body: 'Puede que el código haya cambiado. Escanéalo de nuevo o pídele ayuda a tu mesera.' }
  }
  if (status.value === 404) return { title: 'No encontramos esa página.', body: 'La dirección no existe o cambió de lugar. Vuelve al inicio y sigue desde ahí.' }
  if (status.value === 403) return { title: 'Esta pantalla no es para tu usuario.', body: 'Si la necesitas, pídele permiso a la administración.' }
  return { title: 'Algo falló de nuestro lado.', body: 'Inténtalo otra vez en un momento. Si sigue igual, avisa a la administración.' }
})

const home = computed(() => homeFor(loggedIn.value ? user.value?.role : null))
const homeLabel = computed(() => (loggedIn.value ? `Volver a ${ROLE_LABEL[user.value!.role]}` : 'Ir a entrar'))

useHead(() => ({
  htmlAttrs: { style: brand.style.value },
  title: `${status.value === 404 ? 'No encontrada' : 'Error'}${brand.name.value ? ` · ${brand.name.value}` : ''}`,
  meta: [{ name: 'robots', content: 'noindex' }]
}))

const goHome = () => clearError({ redirect: home.value })
const retry = () => clearError({ redirect: route.fullPath })
</script>

<template>
  <div class="min-h-dvh bg-bg text-ink">
    <main class="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col justify-center gap-8 px-4 py-12" aria-labelledby="error-title">
      <UiBrandLogo class="h-9 self-start" />

      <div class="flex flex-col gap-3">
        <p class="font-mono text-[15px] font-bold tabular text-ink-muted" aria-label="Código de error">{{ status }}</p>
        <h1 id="error-title" :class="['text-[32px] leading-tight', isCarta ? 'font-display fw-display' : 'font-extrabold']">{{ copy.title }}</h1>
        <p class="max-w-[44ch] text-[17px] leading-relaxed text-ink-muted">{{ copy.body }}</p>
      </div>

      <div v-if="!isCarta" class="flex flex-col gap-3 sm:flex-row">
        <UiButton size="lg" icon="house" @click="goHome">{{ homeLabel }}</UiButton>
        <UiButton v-if="status >= 500" size="lg" variant="secondary" icon="refresh-cw" @click="retry">Reintentar</UiButton>
      </div>

      <p v-if="!isCarta && status === 404" class="break-all font-mono text-sm text-ink-muted">{{ route.path }}</p>
    </main>
  </div>
</template>
