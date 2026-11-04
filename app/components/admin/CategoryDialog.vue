<script setup lang="ts">
import { useAdmin, type Category, type Station } from '~/composables/admin/useAdmin'
import { useFormErrors } from '~/composables/admin/useForm'

const props = defineProps<{ category: Category | null; stations: Station[]; nextSort: number }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()
const { send, toApiError } = useAdmin()
const toast = useToast()
const { errors, general, clear, fromServer } = useFormErrors()
const saving = ref(false)
// Con una sola estación no hay nada que elegir: toda categoría sale por ella
const onlyStation = computed(() => (props.stations.length === 1 ? props.stations[0]!.id : null))
const form = reactive({ name: '', defaultStationId: '' })

watch(open, (v) => {
  if (!v) return
  clear()
  form.name = props.category?.name ?? ''
  form.defaultStationId = props.category?.defaultStationId ?? ''
})

async function save() {
  clear()
  if (!form.name.trim()) errors.name = 'Escribe el nombre de la categoría.'
  else if (form.name.trim().length > 60) errors.name = 'Máximo 60 caracteres.'
  if (errors.name) return
  saving.value = true
  try {
    const body = { name: form.name.trim(), defaultStationId: onlyStation.value ?? (form.defaultStationId || null) }
    if (props.category) await send('PATCH', `/api/admin/categories/${props.category.id}`, body)
    else await send('POST', '/api/admin/categories', { ...body, sort: props.nextSort })
    toast.success(props.category ? 'Categoría actualizada.' : 'Categoría creada.')
    open.value = false
    emit('saved')
  } catch (e) {
    fromServer(toApiError(e))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UiDialog v-model:open="open" :title="category ? 'Editar categoría' : 'Nueva categoría'">
    <form id="category-form" class="flex flex-col gap-4" novalidate @submit.prevent="save">
      <UiBanner v-if="general" tone="danger" icon="circle-alert" :title="general" compact />
      <UiField label="Nombre" required :error="errors.name"><UiInput v-model="form.name" maxlength="60" autocomplete="off" /></UiField>
      <UiField v-if="!onlyStation" label="Estación por defecto" hint="Los productos nuevos de esta categoría salen por aquí">
        <UiSelect v-model="form.defaultStationId" :options="[{ value: '', label: 'Sin estación' }, ...stations.map((s) => ({ value: s.id, label: s.name }))]" />
      </UiField>
    </form>
    <template #footer="{ close }">
      <UiButton variant="secondary" @click="close">Cancelar</UiButton>
      <UiButton type="submit" form="category-form" :loading="saving" loading-text="Guardando…">Guardar</UiButton>
    </template>
  </UiDialog>
</template>
