<script setup lang="ts">
import { useAdminSettings } from '~/composables/admin/useSettings'
import { useFormErrors } from '~/composables/admin/useForm'

definePageMeta({ layout: false, roles: PAGE_ROLES.admin, title: 'Admin' })

const settings = useAdminSettings()
const toast = useToast()
const { toApiError } = useApi()
const { errors, general, clear, fromServer } = useFormErrors()
const saving = ref(false)
const form = reactive({ tipsEnabled: true, warnMin: 8, lateMin: 15, brebKey: '', brebQrUrl: '' })

watch(() => settings.data.value, (d) => {
  if (!d) return
  Object.assign(form, {
    tipsEnabled: d.settings.tipsEnabled, warnMin: d.settings.kitchenThresholds.warnMin, lateMin: d.settings.kitchenThresholds.lateMin,
    brebKey: d.settings.payments.brebKey ?? '', brebQrUrl: d.settings.payments.brebQrUrl ?? ''
  })
}, { immediate: true })

const dirty = computed(() => {
  const s = settings.data.value?.settings
  return !!s && (s.tipsEnabled !== form.tipsEnabled || s.kitchenThresholds.warnMin !== form.warnMin || s.kitchenThresholds.lateMin !== form.lateMin
    || (s.payments.brebKey ?? '') !== form.brebKey.trim() || (s.payments.brebQrUrl ?? '') !== form.brebQrUrl.trim())
})

async function save() {
  clear()
  if (!Number.isInteger(form.warnMin) || form.warnMin < 1) errors.warnMin = 'Usa minutos enteros, desde 1.'
  if (!Number.isInteger(form.lateMin) || form.lateMin < 1) errors.lateMin = 'Usa minutos enteros, desde 1.'
  if (!errors.warnMin && !errors.lateMin && form.warnMin >= form.lateMin) errors.warnMin = 'El umbral de atención debe ser menor que el de tarde.'
  const key = form.brebKey.trim()
  if (key && (key.length < 3 || key.length > 60)) errors.brebKey = 'La llave va de 3 a 60 caracteres.'
  const qr = form.brebQrUrl.trim()
  if (qr && !/^(https?:\/\/\S+|\/(?!\/)[\w\-./]+)$/.test(qr)) errors.brebQrUrl = 'Usa una URL completa o una ruta como /brand/breb.png.'
  if (Object.keys(errors).length) return
  saving.value = true
  try {
    await settings.patch({
      tipsEnabled: form.tipsEnabled,
      kitchenThresholds: { warnMin: form.warnMin, lateMin: form.lateMin },
      payments: { brebKey: form.brebKey.trim() || null, brebQrUrl: form.brebQrUrl.trim() || null }
    })
    toast.success('Ajustes guardados.')
  } catch (e) {
    fromServer(toApiError(e))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AdminShell title="Ajustes" description="Propina, cobro por Bre-B y tiempos de las pantallas de barra y cocina.">
    <UiBanner v-if="settings.error.value" tone="danger" icon="circle-alert" title="No pudimos cargar los ajustes." description="Toca para reintentar." @click="settings.load" />
    <UiCard v-else class="max-w-[640px]">
      <UiSkeleton v-if="settings.loading.value" :lines="6" />
      <form v-else class="flex flex-col gap-6" novalidate @submit.prevent="save">
        <UiBanner v-if="general" tone="danger" icon="circle-alert" :title="general" compact />
        <section class="flex flex-col gap-2">
          <h3 class="text-lg font-extrabold">Propina</h3>
          <UiSwitch v-model="form.tipsEnabled" label="Ofrecer propina al cobrar" />
          <p class="text-sm text-ink-muted">Caja muestra las opciones 10 %, otro valor y sin propina. Ninguna viene elegida.</p>
        </section>
        <section class="flex flex-col gap-3">
          <h3 class="text-lg font-extrabold">Tiempos de barra y cocina</h3>
          <p class="text-sm text-ink-muted">Cuentan desde que se envía el pedido. Con el primer umbral el ticket pasa a atención (ámbar); con el segundo, a tarde (rojo).</p>
          <div class="grid grid-cols-2 gap-3">
            <UiField label="Atención desde (min)" :error="errors.warnMin"><UiNumberInput v-model="form.warnMin" :min="1" :max="120" /></UiField>
            <UiField label="Tarde desde (min)" :error="errors.lateMin"><UiNumberInput v-model="form.lateMin" :min="2" :max="240" /></UiField>
          </div>
        </section>
        <section class="flex flex-col gap-3">
          <h3 class="text-lg font-extrabold">Cobro por Bre-B</h3>
          <p class="text-sm text-ink-muted">Caja muestra la llave al cliente cuando elige Bre-B. En la demo el pago solo se registra; no se conecta con el banco.</p>
          <UiField label="Llave Bre-B" hint="Celular, correo, documento o llave con @ que te dio el banco" :error="errors.brebKey">
            <UiInput v-model="form.brebKey" maxlength="60" placeholder="@turestaurante" :invalid="!!errors.brebKey" />
          </UiField>
          <UiField label="Imagen del QR (opcional)" hint="URL o ruta del sitio del QR que entrega el banco" :error="errors.brebQrUrl">
            <UiInput v-model="form.brebQrUrl" maxlength="500" placeholder="/brand/breb.png" :invalid="!!errors.brebQrUrl" />
          </UiField>
        </section>
        <div class="border-t border-line pt-4">
          <UiButton type="submit" icon="check" :loading="saving" loading-text="Guardando…" :disabled="!dirty">{{ dirty ? 'Guardar ajustes' : 'Sin cambios' }}</UiButton>
        </div>
      </form>
    </UiCard>
  </AdminShell>
</template>
