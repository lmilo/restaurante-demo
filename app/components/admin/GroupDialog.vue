<script setup lang="ts">
import { useAdmin, type ModifierGroup } from '~/composables/admin/useAdmin'
import { useFormErrors } from '~/composables/admin/useForm'

const props = defineProps<{ group: ModifierGroup | null }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()
const { send, toApiError } = useAdmin()
const toast = useToast()
const { errors, general, clear, fromServer } = useFormErrors()
const saving = ref(false)
const form = reactive({ name: '', minSelect: 0, maxSelect: 1, active: true, firstModifier: '' })

watch(open, (v) => {
  if (!v) return
  clear()
  Object.assign(form, { name: props.group?.name ?? '', minSelect: props.group?.minSelect ?? 0, maxSelect: props.group?.maxSelect ?? 1, active: props.group?.active ?? true, firstModifier: '' })
})

async function save() {
  clear()
  if (!form.name.trim()) errors.name = 'Escribe el nombre del grupo.'
  else if (form.name.trim().length > 60) errors.name = 'Máximo 60 caracteres.'
  if (form.firstModifier.trim().length > 60) errors.firstModifier = 'Máximo 60 caracteres.'
  if (form.maxSelect < 1) errors.maxSelect = 'El máximo debe ser al menos 1.'
  if (form.minSelect > form.maxSelect) errors.minSelect = 'El mínimo no puede ser mayor que el máximo.'
  if (Object.keys(errors).length) return
  saving.value = true
  try {
    const body = { name: form.name.trim(), minSelect: form.minSelect, maxSelect: form.maxSelect }
    if (props.group) await send('PATCH', `/api/admin/modifier-groups/${props.group.id}`, { ...body, active: form.active })
    else await send('POST', '/api/admin/modifier-groups', { ...body, modifiers: form.firstModifier.trim() ? [{ name: form.firstModifier.trim() }] : [] })
    toast.success(props.group ? 'Grupo actualizado.' : 'Grupo creado.')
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
  <UiDialog v-model:open="open" :title="group ? 'Editar grupo' : 'Nuevo grupo de modificadores'" description="Mínimo 0 = opcional. Mínimo 1 o más = la mesera debe elegir.">
    <form id="group-form" class="flex flex-col gap-4" novalidate @submit.prevent="save">
      <UiBanner v-if="general" tone="danger" icon="circle-alert" :title="general" compact />
      <UiField label="Nombre" required :error="errors.name"><UiInput v-model="form.name" maxlength="60" placeholder="Ej.: Término de la carne" autocomplete="off" /></UiField>
      <div class="grid grid-cols-2 gap-3">
        <UiField label="Mínimo a elegir" :error="errors.minSelect"><UiNumberInput v-model="form.minSelect" :min="0" :max="10" /></UiField>
        <UiField label="Máximo a elegir" :error="errors.maxSelect"><UiNumberInput v-model="form.maxSelect" :min="1" :max="10" /></UiField>
      </div>
      <UiField v-if="!group" label="Primera opción (opcional)" hint="Luego agregas el resto desde la tarjeta del grupo" :error="errors.firstModifier"><UiInput v-model="form.firstModifier" maxlength="60" /></UiField>
      <UiSwitch v-if="group" v-model="form.active" label="Grupo activo" />
    </form>
    <template #footer="{ close }">
      <UiButton variant="secondary" @click="close">Cancelar</UiButton>
      <UiButton type="submit" form="group-form" :loading="saving" loading-text="Guardando…">Guardar</UiButton>
    </template>
  </UiDialog>
</template>
