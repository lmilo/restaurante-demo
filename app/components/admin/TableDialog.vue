<script setup lang="ts">
import { useAdmin, type AdminTable } from '~/composables/admin/useAdmin'
import { useFormErrors } from '~/composables/admin/useForm'

const props = defineProps<{ table: AdminTable | null; nextSort: number }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()
const { send, toApiError } = useAdmin()
const toast = useToast()
const { errors, general, clear, fromServer } = useFormErrors('label')
const saving = ref(false)
const form = reactive({ label: '', seats: 4, shape: 'square' })

watch(open, (v) => {
  if (!v) return
  clear()
  Object.assign(form, { label: props.table?.label ?? '', seats: props.table?.seats ?? 4, shape: props.table?.shape ?? 'square' })
})

async function save() {
  clear()
  const l = form.label.trim()
  if (!l) errors.label = 'Escribe el nombre de la mesa (ej.: 12 o Terraza 3).'
  else if (l.length > 20) errors.label = 'Máximo 20 caracteres.'
  if (form.seats < 1 || form.seats > 30) errors.seats = 'Entre 1 y 30 puestos.'
  if (Object.keys(errors).length) return
  saving.value = true
  try {
    const body = { label: l, seats: form.seats, shape: form.shape }
    if (props.table) await send('PATCH', `/api/admin/tables/${props.table.id}`, body)
    else await send('POST', '/api/admin/tables', { ...body, sort: props.nextSort })
    toast.success(props.table ? 'Mesa actualizada.' : 'Mesa creada. Ya tiene su QR.')
    open.value = false
    emit('saved')
  } catch (e) {
    const err = toApiError(e)
    if (err.code === 'label_taken') errors.label = 'Ya existe una mesa con ese nombre.'
    else fromServer(err)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UiDialog v-model:open="open" :title="table ? `Editar mesa ${table.label}` : 'Nueva mesa'">
    <form id="table-form" class="flex flex-col gap-4" novalidate @submit.prevent="save">
      <UiBanner v-if="general" tone="danger" icon="circle-alert" :title="general" compact />
      <UiField label="Nombre" required :error="errors.label"><UiInput v-model="form.label" maxlength="20" autocomplete="off" /></UiField>
      <div class="grid grid-cols-2 gap-3">
        <UiField label="Puestos" :error="errors.seats"><UiNumberInput v-model="form.seats" :min="1" :max="30" /></UiField>
        <UiField label="Forma"><UiSelect v-model="form.shape" :options="[{ value: 'square', label: 'Cuadrada' }, { value: 'round', label: 'Redonda' }, { value: 'rect', label: 'Rectangular' }]" /></UiField>
      </div>
    </form>
    <template #footer="{ close }">
      <UiButton variant="secondary" @click="close">Cancelar</UiButton>
      <UiButton type="submit" form="table-form" :loading="saving" loading-text="Guardando…">Guardar</UiButton>
    </template>
  </UiDialog>
</template>
