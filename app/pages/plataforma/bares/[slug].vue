<script setup lang="ts">
/** Detalle de un bar: Resumen · Plan y cobro · Estado · Soporte */
import type { PlatformTenantDetail } from '~~/shared/types/api'

definePageMeta({ layout: 'plataforma' })

const route = useRoute()
const slug = computed(() => String(route.params.slug))
const { api } = usePlatformApi()
const { data, status, error, refresh } = await useAsyncData(
  () => `pf-tenant-${slug.value}`,
  () => api<PlatformTenantDetail>(`/api/platform/tenants/${slug.value}`),
  { watch: [slug] }
)
useProductSurface(() => (data.value ? data.value.name : 'Bar'))

const TABS = [
  { id: 'resumen', label: 'Resumen' },
  { id: 'plan', label: 'Plan y cobro' },
  { id: 'estado', label: 'Estado' },
  { id: 'soporte', label: 'Soporte' }
] as const
type TabId = (typeof TABS)[number]['id']
const tab = computed<TabId>({
  get: () => TABS.find((t) => t.id === route.query.tab)?.id ?? 'resumen',
  set: (id) => navigateTo({ query: { ...route.query, tab: id } }, { replace: true })
})

/** Flechas, Inicio y Fin mueven la pestaña (patrón de pestañas del WAI-ARIA) */
function onKey(e: KeyboardEvent) {
  const i = TABS.findIndex((t) => t.id === tab.value)
  const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : null
  if (next === null) return
  e.preventDefault()
  const t = TABS[(next + TABS.length) % TABS.length]!
  tab.value = t.id
  nextTick(() => document.getElementById(`pf-tab-${t.id}`)?.focus())
}
</script>

<template>
  <div>
    <NuxtLink to="/plataforma" class="pf-back"><Icon name="lucide:arrow-left" aria-hidden="true" />Bares</NuxtLink>

    <div v-if="status === 'pending' && !data" role="status" aria-busy="true"><span class="sr-only">Cargando el bar…</span>
      <div v-for="i in 4" :key="i" class="pf-skel" />
    </div>
    <div v-else-if="error || !data" class="pf-notice pf-notice--bad" role="alert">
      <div class="pf-stack" style="gap: 0.5rem">
        <span>{{ error ? platformErrorText(error) : 'No se pudo cargar el bar.' }}</span>
        <button type="button" class="pf-btn pf-btn--secondary pf-btn--sm" style="align-self: start" @click="refresh()">Reintentar</button>
      </div>
    </div>

    <template v-else>
      <div class="pf-head" style="margin-top: 0.5rem">
        <div>
          <h1 class="pf-title or-display">{{ data.name }}</h1>
          <p class="pf-sub"><span class="pf-mono">{{ data.slug }}</span> · {{ data.planLabel }}</p>
        </div>
        <PlataformaStatusChip :status="data.hasAdmin ? data.displayStatus : 'pending'" />
      </div>

      <ul class="pf-tabs" role="tablist" aria-label="Secciones del bar" @keydown="onKey">
        <li v-for="t in TABS" :key="t.id" role="presentation">
          <button :id="`pf-tab-${t.id}`" type="button" role="tab" :aria-selected="tab === t.id" :aria-controls="`pf-panel-${t.id}`" :tabindex="tab === t.id ? 0 : -1" @click="tab = t.id">{{ t.label }}</button>
        </li>
      </ul>

      <div :id="`pf-panel-${tab}`" role="tabpanel" :aria-labelledby="`pf-tab-${tab}`" tabindex="0">
        <PlataformaTabResumen v-if="tab === 'resumen'" :detail="data" />
        <PlataformaTabPlan v-else-if="tab === 'plan'" :detail="data" @saved="refresh()" />
        <PlataformaTabEstado v-else-if="tab === 'estado'" :detail="data" @saved="refresh()" />
        <PlataformaTabSoporte v-else :detail="data" @changed="refresh()" />
      </div>
    </template>
  </div>
</template>
