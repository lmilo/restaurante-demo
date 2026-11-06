<script setup lang="ts">
/** Equipos de todos los bares, con filtro por bar y «sin verse hace más de 14 días»; revocar con confirmación */
import type { PlatformDevice, PlatformTenants } from '~~/shared/types/api'

definePageMeta({ layout: 'plataforma' })
useProductSurface('Equipos')

const { api } = usePlatformApi()
const now = usePlatformNow()
const tenant = ref('')
const stale = ref(false)

const bares = await useAsyncData('pf-tenants', () => api<PlatformTenants>('/api/platform/tenants'))
const { data, status, error, refresh } = await useAsyncData(
  'pf-devices',
  () => api<PlatformDevice[]>('/api/platform/devices', { query: { tenant: tenant.value || undefined, stale: stale.value ? '1' : undefined } }),
  { watch: [tenant, stale] }
)

const STALE_DAYS = 14
const isStale = (d: PlatformDevice) => !d.revokedAt && (!d.lastSeenAt || now.value - new Date(d.lastSeenAt).getTime() > STALE_DAYS * 86_400_000)

const open = ref(false)
const target = ref<PlatformDevice | null>(null)
const act = usePlatformAction()
function ask(d: PlatformDevice) {
  target.value = d
  act.error.value = null
  open.value = true
}
async function revoke() {
  const d = target.value
  if (!d) return
  const ok = await act.run(async () => {
    await api(`/api/platform/devices/${d.id}/revoke`, { method: 'POST', body: { tenantSlug: d.tenantSlug } })
    return true
  })
  if (ok) {
    open.value = false
    act.notice.value = `Equipo «${d.name}» de ${d.tenantName} revocado.`
    await refresh()
  }
}
</script>

<template>
  <div>
    <div class="pf-head">
      <div>
        <h1 class="pf-title or-display">Equipos</h1>
        <p class="pf-sub">Los equipos autorizados de todos los bares. Revocar uno lo saca al instante.</p>
      </div>
    </div>

    <div class="pf-filters">
      <div class="pf-field">
        <label for="pf-dbar">Bar</label>
        <select id="pf-dbar" v-model="tenant" class="pf-select">
          <option value="">Todos los bares</option>
          <option v-for="b in bares.data.value ?? []" :key="b.slug" :value="b.slug">{{ b.name }}</option>
        </select>
      </div>
      <label class="pf-switch"><input v-model="stale" type="checkbox">Sin verse hace más de {{ STALE_DAYS }} días</label>
    </div>

    <p class="pf-ok" role="status" style="margin-bottom: 1rem">{{ act.notice.value }}</p>

    <div>
      <div v-if="status === 'pending' && !data" role="status" aria-busy="true"><span class="sr-only">Cargando equipos…</span><div v-for="i in 5" :key="i" class="pf-skel" /></div>
      <div v-else-if="error" class="pf-notice pf-notice--bad" role="alert">
        <div class="pf-stack" style="gap: 0.5rem">
          <span>{{ platformErrorText(error) }}</span>
          <button type="button" class="pf-btn pf-btn--secondary pf-btn--sm" style="align-self: start" @click="refresh()">Reintentar</button>
        </div>
      </div>
      <div v-else-if="!data?.length" class="pf-empty">
        <Icon name="lucide:tablet-smartphone" size="32" aria-hidden="true" />
        <strong>{{ stale ? 'Todos los equipos se han visto hace poco' : 'No hay equipos' }}</strong>
        <span>{{ stale ? 'Quita el filtro para verlos todos.' : 'Cuando un bar autorice un equipo, aparece aquí.' }}</span>
      </div>
      <div v-else class="pf-tablewrap">
        <table class="pf-table">
          <caption>Equipos autorizados</caption>
          <thead>
            <tr>
              <th scope="col">Equipo</th>
              <th scope="col">Bar</th>
              <th scope="col">Creado</th>
              <th scope="col">Visto</th>
              <th scope="col">Estado</th>
              <th scope="col"><span class="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="d in data" :key="d.id">
              <td>{{ d.name }}</td>
              <td><NuxtLink :to="`/plataforma/bares/${d.tenantSlug}`" class="pf-rowlink">{{ d.tenantName }}</NuxtLink></td>
              <td class="is-nowrap">{{ fechaCorta(d.createdAt?.slice(0, 10)) }}</td>
              <td class="is-nowrap">{{ haceCuanto(d.lastSeenAt, now) }}</td>
              <td>
                <span v-if="d.revokedAt" class="pf-chip pf-chip--bad">Revocado</span>
                <span v-else-if="isStale(d)" class="pf-chip pf-chip--warn">Sin verse</span>
                <span v-else class="pf-chip pf-chip--ok">Activo</span>
              </td>
              <td class="is-actions"><button v-if="!d.revokedAt" type="button" class="pf-btn pf-btn--danger-ghost pf-btn--touch" :aria-label="`Revocar ${d.name} de ${d.tenantName}`" @click="ask(d)">Revocar</button></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <PlataformaDialog v-model:open="open" :busy="act.busy.value" :title="`¿Revocar «${target?.name ?? ''}»?`" :description="`Sale de ${target?.tenantName ?? ''} al instante y no vuelve a entrar hasta que lo autorices de nuevo con un código.`">
      <p class="pf-err" role="alert">{{ act.error.value }}</p>
      <template #footer="{ close }">
        <button type="button" class="pf-btn pf-btn--secondary" @click="close">Cancelar</button>
        <button type="button" class="pf-btn pf-btn--danger" :disabled="act.busy.value" @click="revoke">{{ act.busy.value ? 'Revocando…' : 'Revocar equipo' }}</button>
      </template>
    </PlataformaDialog>
  </div>
</template>
