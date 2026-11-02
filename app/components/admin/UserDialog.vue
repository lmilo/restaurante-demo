<script setup lang="ts">
import { useAdmin, type AdminUser } from '~/composables/admin/useAdmin'
import { useFormErrors } from '~/composables/admin/useForm'

const props = defineProps<{ user: AdminUser | null }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()
const { send, toApiError } = useAdmin()
const toast = useToast()
const { errors, general, clear, fromServer } = useFormErrors()
const saving = ref(false)
const form = reactive({ name: '', role: 'mesero', pin: '', showPin: false })
const ROLES = [
  { value: 'mesero', label: 'Mesero(a)' },
  { value: 'cocina', label: 'Cocina (pantalla)' },
  { value: 'cajero', label: 'Cajero(a)' },
  { value: 'admin', label: 'Administrador(a)' }
]

watch(open, (v) => {
  if (!v) return
  clear()
  Object.assign(form, { name: props.user?.name ?? '', role: props.user?.role ?? 'mesero', pin: '', showPin: false })
})
// El PIN se oculta solo a los 5 s (LAYOUT.md §Admin)
let hide: ReturnType<typeof setTimeout> | null = null
watch(() => form.showPin, (on) => {
  if (hide) clearTimeout(hide)
  if (on) hide = setTimeout(() => (form.showPin = false), 5000)
})
onBeforeUnmount(() => hide && clearTimeout(hide))

async function save() {
  clear()
  if (!form.name.trim()) errors.name = 'Escribe el nombre.'
  else if (form.name.trim().length > 60) errors.name = 'Máximo 60 caracteres.'
  if (!props.user && !/^\d{4}$/.test(form.pin)) errors.pin = 'El PIN debe tener exactamente 4 dígitos.'
  if (props.user && form.pin && !/^\d{4}$/.test(form.pin)) errors.pin = 'El PIN nuevo debe tener exactamente 4 dígitos.'
  if (Object.keys(errors).length) return
  saving.value = true
  try {
    const body: Record<string, unknown> = { name: form.name.trim(), role: form.role }
    if (form.pin) body.pin = form.pin
    if (props.user) await send('PATCH', `/api/admin/users/${props.user.id}`, body)
    else await send('POST', '/api/admin/users', body)
    toast.success(props.user ? 'Usuario actualizado.' : 'Usuario creado.')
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
  <UiDialog v-model:open="open" :title="user ? `Editar a ${user.name}` : 'Nuevo usuario'">
    <form id="user-form" class="flex flex-col gap-4" novalidate @submit.prevent="save">
      <UiBanner v-if="general" tone="danger" icon="circle-alert" :title="general" compact />
      <UiField label="Nombre" required :error="errors.name"><UiInput v-model="form.name" maxlength="60" autocomplete="off" /></UiField>
      <UiField label="Rol"><UiSelect v-model="form.role" :options="ROLES" /></UiField>
      <UiField :label="user ? 'PIN nuevo (opcional)' : 'PIN de 4 dígitos'" :required="!user" :hint="user ? 'Déjalo vacío para conservar el actual. Por seguridad, el PIN guardado no se puede ver.' : 'Cuatro dígitos. Cambiarlo cierra la sesión abierta de esa persona.'" :error="errors.pin">
        <div class="flex gap-2">
          <UiInput v-model="form.pin" :type="form.showPin ? 'text' : 'password'" inputmode="numeric" maxlength="4" autocomplete="new-password" class="flex-1" />
          <UiButton variant="secondary" :icon="form.showPin ? 'eye-off' : 'eye'" :aria-pressed="form.showPin" @click="form.showPin = !form.showPin">{{ form.showPin ? 'Ocultar' : 'Mostrar' }}</UiButton>
        </div>
      </UiField>
    </form>
    <template #footer="{ close }">
      <UiButton variant="secondary" @click="close">Cancelar</UiButton>
      <UiButton type="submit" form="user-form" :loading="saving" loading-text="Guardando…">Guardar</UiButton>
    </template>
  </UiDialog>
</template>
