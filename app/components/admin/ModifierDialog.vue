<script setup lang="ts">
import { useAdmin, type Modifier } from '~/composables/admin/useAdmin'
import { useFormErrors } from '~/composables/admin/useForm'

const props = defineProps<{ groupId: string; modifier: Modifier | null; groupName: string }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()
const { send, toApiError } = useAdmin()
const toast = useToast()
const { errors, general, clear, fromServer } = useFormErrors()
const saving = ref(false)
const form = reactive({ name: '', priceDelta: 0, active: true })

watch(open, (v) => {
  if (!v) return
  clear()
  Object.assign(form, { name: props.modifier?.name ?? '', priceDelta: props.modifier?.priceDelta ?? 0, active: props.modifier?.active ?? true })
})

async function save() {
  clear()
  if (!form.name.trim()) errors.name = 'Escribe el nombre de la opción.'
  else if (form.name.trim().length > 60) errors.name = 'Máximo 60 caracteres.'
  if (errors.name) return
  saving.value = true
  try {
    const body = { name: form.name.trim(), priceDelta: form.priceDelta }
    if (props.modifier) await send('PATCH', `/api/admin/modifiers/${props.modifier.id}`, { ...body, active: form.active })
    else await send('POST', '/api/admin/modifiers', { ...body, groupId: props.groupId })
    toast.success(props.modifier ? 'Opción actualizada.' : 'Opción agregada.')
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
  <UiDialog v-model:open="open" :title="modifier ? 'Editar opción' : 'Nueva opción'" :description="`Grupo: ${groupName}`">
    <form id="modifier-form" class="flex flex-col gap-4" novalidate @submit.prevent="save">
      <UiBanner v-if="general" tone="danger" icon="circle-alert" :title="general" compact />
      <UiField label="Nombre" required :error="errors.name"><UiInput v-model="form.name" maxlength="60" autocomplete="off" /></UiField>
      <UiField label="Recargo (COP)" hint="0 = sin costo extra"><UiNumberInput v-model="form.priceDelta" :min="0" :step="500" money /></UiField>
      <UiSwitch v-if="modifier" v-model="form.active" label="Opción activa" />
    </form>
    <template #footer="{ close }">
      <UiButton variant="secondary" @click="close">Cancelar</UiButton>
      <UiButton type="submit" form="modifier-form" :loading="saving" loading-text="Guardando…">Guardar</UiButton>
    </template>
  </UiDialog>
</template>
