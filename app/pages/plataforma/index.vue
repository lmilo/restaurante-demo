<script setup lang="ts">
/** Bares: lista del proveedor con plan, mensualidad, estado y uso */
import type { PlatformTenant, PlatformTenants } from '~~/shared/types/api'

definePageMeta({ layout: 'plataforma', middleware: 'platform' })
useProductSurface('Bares')

const { api } = usePlatformApi()
const now = usePlatformNow()
const { data, status, error, refresh } = await useAsyncData('pf-tenants', () => api<PlatformTenants>('/api/platform/tenants'))

const q = ref('')
const state = ref('')

/** Un bar sin administrador aún no activó su enlace: se marca aparte del estado de cobro */
const chipOf = (t: PlatformTenant) => (!t.hasAdmin ? 'pending' : t.displayStatus)

const rows = computed(() => {
  const term = q.value.trim().toLowerCase()
  return (data.value ?? [])
    .filter((t) => !state.value || chipOf(t) === state.value)
    .filter((t) => !term || t.name.toLowerCase().includes(term) || t.slug.includes(term))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
})

</script>

<template>
  <div>
    <div class="pf-head">
      <div>
        <h1 class="pf-title or-display">Bares</h1>
        <p class="pf-sub">{{ data ? `${data.length} ${data.length === 1 ? 'bar' : 'bares'}` : 'Cargando…' }}</p>
      </div>
      <NuxtLink to="/plataforma/bares/nuevo" class="pf-btn"><Icon name="lucide:plus" aria-hidden="true" />Dar de alta</NuxtLink>
    </div>

    <div class="pf-filters">
      <div class="pf-field pf-field--grow">
        <label for="pf-q">Buscar</label>
        <input id="pf-q" v-model="q" class="pf-input" type="search" placeholder="Nombre o identificador" autocomplete="off">
      </div>
      <div class="pf-field">
        <label for="pf-state">Estado</label>
        <select id="pf-state" v-model="state" class="pf-select">
          <option value="">Todos</option>
          <option value="active">Al día</option>
          <option value="past_due">Debe</option>
          <option value="suspended">Pausado</option>
          <option value="demo">Demo</option>
          <option value="pending">Sin activar</option>
        </select>
      </div>
    </div>

    <div aria-live="polite">
      <div v-if="status === 'pending' && !data" aria-busy="true" aria-label="Cargando bares">
        <div v-for="i in 5" :key="i" class="pf-skel" />
      </div>
      <div v-else-if="error" class="pf-notice pf-notice--bad" role="alert">
        <div class="pf-stack" style="gap: 0.5rem">
          <span>{{ platformErrorText(error) }}</span>
          <button type="button" class="pf-btn pf-btn--secondary pf-btn--sm" style="align-self: start" @click="refresh()">Reintentar</button>
        </div>
      </div>
      <div v-else-if="!rows.length" class="pf-empty">
        <Icon name="lucide:store" size="32" aria-hidden="true" />
        <template v-if="data?.length">
          <strong>Ningún bar coincide</strong>
          <span>Cambia la búsqueda o el estado.</span>
        </template>
        <template v-else>
          <strong>Aún no hay bares</strong>
          <span>Da de alta el primero y le sale un enlace para que su dueño cree el PIN.</span>
          <NuxtLink to="/plataforma/bares/nuevo" class="pf-btn">Dar de alta</NuxtLink>
        </template>
      </div>
      <div v-else class="pf-tablewrap">
        <table class="pf-table">
          <caption>Bares de Otra Ronda</caption>
          <thead>
            <tr>
              <th scope="col">Bar</th>
              <th scope="col">Plan</th>
              <th scope="col" class="is-num">Mensual</th>
              <th scope="col" class="is-num">Corte</th>
              <th scope="col">Estado</th>
              <th scope="col">Último uso</th>
              <th scope="col" class="is-num">Equipos</th>
              <th scope="col" class="is-num">Órdenes 7 d</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in rows" :key="t.id">
              <td class="pf-namecell">
                <NuxtLink :to="`/plataforma/bares/${t.slug}`" class="pf-rowlink">{{ t.name }}</NuxtLink>
                <span class="pf-mono pf-muted pf-sub">{{ t.slug }}</span>
              </td>
              <td>
                {{ t.planLabel }}
                <span v-if="t.kind === 'fundador'" class="pf-muted pf-sub">fundador</span>
              </td>
              <td class="is-num">
                {{ t.kind === 'demo' ? '—' : pesos(t.monthly) }}
                <span v-if="t.freePeriod && t.billingStartsOn" class="pf-sub pf-free" :title="`Primer cobro: ${fechaCorta(t.billingStartsOn)}`">Gratis hasta {{ fechaCorta(t.billingStartsOn).replace(/\s\d{4}$/, '').replace(' ', '\u00a0') }}</span>
              </td>
              <td class="is-num">{{ t.cutDay }}</td>
              <td><PlataformaStatusChip :status="chipOf(t)" /></td>
              <td class="is-nowrap">{{ haceCuanto(t.lastActivity, now) }}</td>
              <td class="is-num">{{ t.devicesActive }}</td>
              <td class="is-num">{{ t.orders7d }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
