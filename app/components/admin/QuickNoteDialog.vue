<script setup lang="ts">
import { useAdmin, type Category, type AdminProduct, type QuickNote } from '~/composables/admin/useAdmin'
import { useFormErrors } from '~/composables/admin/useForm'

const props = defineProps<{ note: QuickNote | null; categories: Category[]; products: AdminProduct[] }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()
const { send, toApiError } = useAdmin()
const toast = useToast()
const { errors, general, clear, fromServer } = useFormErrors('text')
const saving = ref(false)
const form = reactive({ text: '', scope: 'global' as QuickNote['scope'], categoryId: '', productId: '', active: true })

watch(open, (v) => {
  if (!v) return
  clear()
  const n = props.note
  Object.assign(form, { text: n?.text ?? '', scope: n?.scope ?? 'global', categoryId: n?.categoryId ?? '', productId: n?.productId ?? '', active: n?.active ?? true })
})

async function save() {
  clear()
  const t = form.text.trim()
  if (!t) errors.text = 'Escribe la nota (ej.: sin cebolla).'
  else if (t.length > 60) errors.text = 'Máximo 60 caracteres.'
  if (form.scope === 'category' && !form.categoryId) errors.categoryId = 'Elige la categoría.'
  if (form.scope === 'product' && !form.productId) errors.productId = 'Elige el producto.'
  if (Object.keys(errors).length) return
  saving.value = true
  try {
    const body = {
      text: t, scope: form.scope, active: form.active,
      categoryId: form.scope === 'category' ? form.categoryId : null,
      productId: form.scope === 'product' ? form.productId : null
    }
    if (props.note) await send('PATCH', `/api/admin/quick-notes/${props.note.id}`, body)
    else await send('POST', '/api/admin/quick-notes', body)
    toast.success(props.note ? 'Nota actualizada.' : 'Nota creada.')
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
  <UiDialog v-model:open="open" :title="note ? 'Editar nota rápida' : 'Nueva nota rápida'">
    <form id="note-form" class="flex flex-col gap-4" novalidate @submit.prevent="save">
      <UiBanner v-if="general" tone="danger" icon="circle-alert" :title="general" compact />
      <UiField label="Texto" required :error="errors.text"><UiInput v-model="form.text" maxlength="60" autocomplete="off" /></UiField>
      <UiField label="Dónde aparece">
        <UiSelect v-model="form.scope" :options="[{ value: 'global', label: 'En toda la carta' }, { value: 'category', label: 'En una categoría' }, { value: 'product', label: 'En un plato' }]" />
      </UiField>
      <UiField v-if="form.scope === 'category'" label="Categoría" required :error="errors.categoryId">
        <UiSelect v-model="form.categoryId" placeholder="Elige una categoría" :options="categories.map((c) => ({ value: c.id, label: c.name }))" />
      </UiField>
      <UiField v-if="form.scope === 'product'" label="Plato" required :error="errors.productId">
        <UiSelect v-model="form.productId" placeholder="Elige un producto" :options="products.map((p) => ({ value: p.id, label: p.name }))" />
      </UiField>
      <UiSwitch v-if="note" v-model="form.active" label="Nota activa" />
    </form>
    <template #footer="{ close }">
      <UiButton variant="secondary" @click="close">Cancelar</UiButton>
      <UiButton type="submit" form="note-form" :loading="saving" loading-text="Guardando…">Guardar</UiButton>
    </template>
  </UiDialog>
</template>
