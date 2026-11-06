<script setup lang="ts">
/**
 * Soporte: código para autorizar un equipo, equipos del bar (revocar), PIN del administrador
 * (restablecer y desbloquear) y enlace de activación. Los valores secretos se muestran una sola vez.
 */
import type { PlatformTenantDetail, PlatformTenantDevice, PlatformTenantUser } from '~~/shared/types/api'

const props = defineProps<{ detail: PlatformTenantDetail }>()
const emit = defineEmits<{ changed: [] }>()
const { api } = usePlatformApi()
const platformMe = usePlatformMe()
const now = usePlatformNow()
const base = computed(() => `/api/platform/tenants/${props.detail.slug}`)
const phone = computed(() => props.detail.account?.contactPhone ?? '')
const contact = computed(() => props.detail.account?.contactName ?? '')

// ── Código de equipo ─────────────────────────────────────────────
const deviceName = ref('Equipo nuevo')
const enroll = usePlatformAction()
const code = ref<{ code: string; url: string } | null>(null)
async function makeCode() {
  const r = await enroll.run(() => api<{ code: string; url: string; expiresAt: string }>(`${base.value}/enroll-code`, { method: 'POST', body: { name: deviceName.value.trim() } }))
  if (r) code.value = { code: r.code, url: rebaseUrl(r.url, window.location.origin) }
}

// ── Equipos ──────────────────────────────────────────────────────
const { data: devices, status: devStatus, error: devError, refresh: refreshDevices } = await useAsyncData(
  () => `pf-devs-${props.detail.slug}`,
  () => api<PlatformTenantDevice[]>(`${base.value}/devices`)
)
const revokeOpen = ref(false)
const revoking = ref<{ id: string; name: string } | null>(null)
const rev = usePlatformAction()
function askRevoke(d: { id: string; name: string }) {
  revoking.value = d
  rev.error.value = null
  revokeOpen.value = true
}
async function doRevoke() {
  if (!revoking.value) return
  const id = revoking.value.id
  const ok = await rev.run(async () => {
    await api(`${base.value}/devices/${id}/revoke`, { method: 'POST' })
    return true
  })
  if (ok) {
    revokeOpen.value = false
    rev.notice.value = `Equipo «${revoking.value.name}» revocado.`
    await refreshDevices()
    emit('changed')
  }
}

// ── Personal: PIN y desbloqueo ───────────────────────────────────
const { data: users, status: usersStatus, error: usersError, refresh: refreshUsers } = await useAsyncData(
  () => `pf-users-${props.detail.slug}`,
  () => api<PlatformTenantUser[]>(`${base.value}/users`)
)
const admins = computed(() => (users.value ?? []).filter((u) => u.role === 'admin'))
const pinOpen = ref(false)
const pinTarget = ref<{ id: string; name: string } | null>(null)
const pin = ref<string | null>(null)
const pinAct = usePlatformAction()
watch(pinOpen, (v) => {
  if (!v) pin.value = null
})
function askPin(u: { id: string; name: string }) {
  pinTarget.value = u
  pin.value = null
  pinAct.error.value = null
  pinOpen.value = true
}
async function doPin() {
  if (!pinTarget.value) return
  const id = pinTarget.value.id
  const r = await pinAct.run(() => api<{ pin: string }>(`${base.value}/users/${id}/reset-pin`, { method: 'POST' }))
  if (r) pin.value = r.pin
}
const unlock = usePlatformAction()
async function doUnlock(u: { id: string; name: string }) {
  const r = await unlock.run(() => api(`${base.value}/users/${u.id}/unlock`, { method: 'POST' }), `${u.name} quedó desbloqueado.`)
  if (r) await refreshUsers()
}

// ── Enlace de activación ─────────────────────────────────────────
const act = usePlatformAction()
const link = ref<{ url: string; expiresAt: string } | null>(null)
async function makeLink() {
  const r = await act.run(() => api<{ activationUrl: string; expiresAt: string }>(`${base.value}/activation`, { method: 'POST' }))
  if (r) link.value = { url: rebaseUrl(r.activationUrl, window.location.origin), expiresAt: r.expiresAt }
}
const linkText = computed(() => (link.value ? activationMessage({ contactName: contact.value, senderName: platformMe.value?.user.name, barName: props.detail.name, url: link.value.url }) : ''))
const codeText = computed(() => (code.value ? enrollMessage({ barName: props.detail.name, code: code.value.code, url: code.value.url }) : ''))
const ROLE: Record<string, string> = { admin: 'Administrador', mesera: 'Mesera', caja: 'Caja', barra: 'Barra', cocina: 'Cocina' }
</script>

<template>
  <div>
    <!-- Código de equipo -->
    <section class="pf-card" aria-labelledby="pf-code">
      <div class="pf-card__head"><h2 id="pf-code" class="pf-h2">Autorizar un equipo</h2></div>
      <form class="pf-filters" style="margin-bottom: 0" novalidate @submit.prevent="makeCode">
        <div class="pf-field pf-field--grow">
          <label for="pf-devname">Nombre del equipo</label>
          <input id="pf-devname" v-model="deviceName" class="pf-input" maxlength="60" autocomplete="off">
        </div>
        <button type="submit" class="pf-btn" :disabled="enroll.busy.value || !deviceName.trim()">{{ enroll.busy.value ? 'Generando…' : 'Generar código' }}</button>
      </form>
      <p class="pf-err" role="alert" style="margin-top: 0.5rem">{{ enroll.error.value }}</p>
      <div v-if="code" style="margin-top: 1rem" class="pf-stack">
        <p class="pf-code-input pf-mono" style="height: auto; letter-spacing: 0.35em" aria-label="Código de 6 dígitos">{{ code.code }}</p>
        <PlataformaSecret label="Enlace para autorizar (vence en 10 minutos, sirve una vez)" :value="code.url" :whatsapp="whatsappUrl(phone, codeText)" />
      </div>
    </section>

    <!-- Equipos del bar -->
    <section class="pf-card" aria-labelledby="pf-devs">
      <div class="pf-card__head"><h2 id="pf-devs" class="pf-h2">Equipos del bar</h2></div>
      <div>
        <div v-if="devStatus === 'pending' && !devices" role="status" aria-busy="true"><span class="sr-only">Cargando equipos…</span><div v-for="i in 2" :key="i" class="pf-skel" /></div>
        <div v-else-if="devError" class="pf-notice pf-notice--bad" role="alert">{{ platformErrorText(devError) }}</div>
        <p v-else-if="!devices?.length" class="pf-muted">Este bar aún no tiene equipos autorizados.</p>
        <div v-else class="pf-tablewrap">
          <table class="pf-table">
            <caption>Equipos del bar</caption>
            <thead><tr><th scope="col">Equipo</th><th scope="col">Creado</th><th scope="col">Visto</th><th scope="col">Estado</th><th scope="col"><span class="sr-only">Acciones</span></th></tr></thead>
            <tbody>
              <tr v-for="d in devices" :key="d.id">
                <td>{{ d.name }}</td>
                <td class="is-nowrap">{{ fechaCorta(d.createdAt.slice(0, 10)) }}</td>
                <td class="is-nowrap">{{ haceCuanto(d.lastSeenAt, now) }}</td>
                <td><span class="pf-chip" :class="d.revokedAt ? 'pf-chip--bad' : 'pf-chip--ok'">{{ d.revokedAt ? 'Revocado' : 'Activo' }}</span></td>
                <td class="is-actions"><button v-if="!d.revokedAt" type="button" class="pf-btn pf-btn--danger-ghost pf-btn--touch" :aria-label="`Revocar ${d.name}`" @click="askRevoke(d)">Revocar</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <p class="pf-ok" role="status" style="margin-top: 0.5rem">{{ rev.notice.value }}</p>
    </section>

    <!-- Administradores: PIN -->
    <section class="pf-card" aria-labelledby="pf-pin">
      <div class="pf-card__head"><h2 id="pf-pin" class="pf-h2">Administrador del bar</h2></div>
      <div>
        <div v-if="usersStatus === 'pending' && !users" aria-busy="true"><div class="pf-skel" /></div>
        <div v-else-if="usersError" class="pf-notice pf-notice--bad" role="alert">{{ platformErrorText(usersError) }}</div>
        <p v-else-if="!admins.length" class="pf-muted">Este bar aún no tiene administrador: su dueño no ha abierto el enlace de activación.</p>
        <div v-else class="pf-tablewrap">
          <table class="pf-table">
            <caption>Administradores</caption>
            <thead><tr><th scope="col">Nombre</th><th scope="col">Rol</th><th scope="col">Estado</th><th scope="col"><span class="sr-only">Acciones</span></th></tr></thead>
            <tbody>
              <tr v-for="u in admins" :key="u.id">
                <td>{{ u.name }}</td>
                <td>{{ ROLE[u.role] ?? u.role }}</td>
                <td>
                  <span v-if="!u.active" class="pf-chip">Inactivo</span>
                  <span v-else-if="u.locked" class="pf-chip pf-chip--warn">Bloqueado</span>
                  <span v-else class="pf-chip pf-chip--ok">Activo</span>
                </td>
                <td class="is-actions">
                  <button v-if="u.locked" type="button" class="pf-btn pf-btn--ghost pf-btn--sm" :disabled="unlock.busy.value" @click="doUnlock(u)">Desbloquear</button>
                  <button type="button" class="pf-btn pf-btn--ghost pf-btn--sm" @click="askPin(u)">Restablecer PIN</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <p class="pf-ok" role="status" style="margin-top: 0.5rem">{{ unlock.notice.value }}</p>
      <p class="pf-err" role="alert">{{ unlock.error.value }}</p>
    </section>

    <!-- Enlace de activación -->
    <section v-if="!detail.hasAdmin" class="pf-card" aria-labelledby="pf-act">
      <div class="pf-card__head"><h2 id="pf-act" class="pf-h2">Enlace de activación</h2></div>
      <p style="margin-bottom: 1rem">El dueño aún no activó el bar. Un enlace nuevo invalida el anterior y vence en 48 horas.</p>
      <button type="button" class="pf-btn" :disabled="act.busy.value" @click="makeLink">{{ act.busy.value ? 'Generando…' : link ? 'Generar otro enlace' : 'Generar enlace nuevo' }}</button>
      <p class="pf-err" role="alert" style="margin-top: 0.5rem">{{ act.error.value }}</p>
      <div v-if="link" class="pf-stack" style="margin-top: 1rem">
        <div class="pf-notice pf-notice--warn" role="status">Este enlace se muestra solo ahora. Si lo pierdes, genera otro.</div>
        <PlataformaSecret label="Enlace de activación" :value="link.url" :whatsapp="whatsappUrl(phone, linkText)" />
      </div>
    </section>

    <!-- Revocar equipo -->
    <PlataformaDialog v-model:open="revokeOpen" :busy="rev.busy.value" :title="`¿Revocar «${revoking?.name ?? ''}»?`" description="El equipo sale al instante y no puede volver a entrar hasta que lo autorices de nuevo con un código.">
      <p class="pf-err" role="alert">{{ rev.error.value }}</p>
      <template #footer="{ close }">
        <button type="button" class="pf-btn pf-btn--secondary" @click="close">Cancelar</button>
        <button type="button" class="pf-btn pf-btn--danger" :disabled="rev.busy.value" @click="doRevoke">{{ rev.busy.value ? 'Revocando…' : 'Revocar equipo' }}</button>
      </template>
    </PlataformaDialog>

    <!-- Restablecer PIN -->
    <PlataformaDialog v-model:open="pinOpen" :busy="pinAct.busy.value" :title="pin ? 'PIN temporal' : `¿Restablecer el PIN de ${pinTarget?.name ?? ''}?`" :description="pin ? undefined : 'Se crea un PIN nuevo de 4 dígitos y se cierran sus sesiones abiertas. Se muestra una sola vez.'">
      <template v-if="pin">
        <div class="pf-notice pf-notice--warn" role="status">Pásaselo por un canal privado. No se vuelve a mostrar y pídele que lo cambie al entrar.</div>
        <PlataformaSecret label="PIN temporal" :value="pin" />
      </template>
      <p v-else class="pf-err" role="alert">{{ pinAct.error.value }}</p>
      <template #footer="{ close }">
        <template v-if="pin"><button type="button" class="pf-btn" @click="close">Listo</button></template>
        <template v-else>
          <button type="button" class="pf-btn pf-btn--secondary" @click="close">Cancelar</button>
          <button type="button" class="pf-btn pf-btn--danger" :disabled="pinAct.busy.value" @click="doPin">{{ pinAct.busy.value ? 'Restableciendo…' : 'Restablecer PIN' }}</button>
        </template>
      </template>
    </PlataformaDialog>
  </div>
</template>
