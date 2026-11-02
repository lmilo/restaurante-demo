<script setup lang="ts">
import { useAdminSettings } from '~/composables/admin/useSettings'
import { useFormErrors } from '~/composables/admin/useForm'

definePageMeta({ layout: false, roles: PAGE_ROLES.admin, title: 'Admin' })

const settings = useAdminSettings()
const toast = useToast()
const { toApiError } = useApi()
const { errors, general, clear, fromServer } = useFormErrors()
const saving = ref(false)
const form = reactive({ tipsEnabled: true, warnMin: 8, lateMin: 15 })

watch(() => settings.data.value, (d) => {
  if (!d) return
  Object.assign(form, { tipsEnabled: d.settings.tipsEnabled, warnMin: d.settings.kitchenThresholds.warnMin, lateMin: d.settings.kitchenThresholds.lateMin })
}, { immediate: true })

const dirty = computed(() => {
  const s = settings.data.value?.settings
  return !!s && (s.tipsEnabled !== form.tipsEnabled || s.kitchenThresholds.warnMin !== form.warnMin || s.kitchenThresholds.lateMin !== form.lateMin)
})

async function save() {
  clear()
  if (!Number.isInteger(form.warnMin) || form.warnMin < 1) errors.warnMin = 'Usa minutos enteros, desde 1.'
  if (!Number.isInteger(form.lateMin) || form.lateMin < 1) errors.lateMin = 'Usa minutos enteros, desde 1.'
  if (!errors.warnMin && !errors.lateMin && form.warnMin >= form.lateMin) errors.warnMin = 'El umbral de atención debe ser menor que el de tarde.'
  if (Object.keys(errors).length) return
  saving.value = true
  try {
    await settings.patch({ tipsEnabled: form.tipsEnabled, kitchenThresholds: { warnMin: form.warnMin, lateMin: form.lateMin } })
    toast.success('Ajustes guardados.')
  } catch (e) {
    fromServer(toApiError(e))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AdminShell title="Ajustes" description="Propina y tiempos de la pantalla de cocina.">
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
          <h3 class="text-lg font-extrabold">Tiempos de cocina</h3>
          <p class="text-sm text-ink-muted">Cuentan desde que se envía el plato. Con el primer umbral el ticket pasa a atención (ámbar); con el segundo, a tarde (rojo).</p>
          <div class="grid grid-cols-2 gap-3">
            <UiField label="Atención desde (min)" :error="errors.warnMin"><UiNumberInput v-model="form.warnMin" :min="1" :max="120" /></UiField>
            <UiField label="Tarde desde (min)" :error="errors.lateMin"><UiNumberInput v-model="form.lateMin" :min="2" :max="240" /></UiField>
          </div>
        </section>
        <div class="border-t border-line pt-4">
          <UiButton type="submit" icon="check" :loading="saving" loading-text="Guardando…" :disabled="!dirty">{{ dirty ? 'Guardar ajustes' : 'Sin cambios' }}</UiButton>
        </div>
      </form>
    </UiCard>
  </AdminShell>
</template>
