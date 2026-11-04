<script setup lang="ts">
/** Panel lateral para crear o editar un plato. Valida en el cliente y muestra los errores del servidor por campo. */
import { useAdmin, type AdminProduct, type Category, type ModifierGroup, type Station } from '~/composables/admin/useAdmin'
import { useFormErrors } from '~/composables/admin/useForm'

const props = defineProps<{ product: AdminProduct | null; categories: Category[]; stations: Station[]; groups: ModifierGroup[]; defaultCategoryId?: string | null }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()

const { send, toApiError } = useAdmin()
const toast = useToast()
const { errors, general, clear, fromServer } = useFormErrors()
const saving = ref(false)

const onlyStation = computed(() => (props.stations.length === 1 ? props.stations[0]!.id : null))
const blank = () => ({
  name: '', description: '', categoryId: (props.defaultCategoryId ?? null) as string | null, price: 0, taxCode: 'INC8' as AdminProduct['taxCode'],
  stationId: '' as string, imageUrl: '', limited: false, portionsLeft: 10, sort: 0, allergens: '', modifierGroupIds: [] as string[], isAvailable: true, sku: '', isDaily: false
})
const form = reactive(blank())

watch(
  () => [open.value, props.product],
  () => {
    if (!open.value) return
    clear()
    const p = props.product
    Object.assign(form, blank())
    if (p) {
      Object.assign(form, {
        name: p.name, description: p.description ?? '', categoryId: p.categoryId as string | null, price: p.price, taxCode: p.taxCode, stationId: p.stationId ?? '',
        imageUrl: p.imageUrl ?? '', limited: p.portionsLeft != null, portionsLeft: p.portionsLeft ?? 10, sort: p.sort,
        allergens: p.allergens.join(', '), modifierGroupIds: [...p.modifierGroupIds], isAvailable: p.isAvailable, sku: p.sku ?? '', isDaily: p.isDaily
      })
    }
  },
  { immediate: true }
)

const TAX = [
  { value: 'INC8', label: 'INC 8 %' },
  { value: 'IVA19', label: 'IVA 19 %' },
  { value: 'EXCL', label: 'Excluido de impuesto' }
]

function validate() {
  clear()
  const n = form.name.trim()
  if (!n) errors.name = 'Escribe el nombre del producto.'
  else if (n.length > 80) errors.name = 'Máximo 80 caracteres.'
  if (!form.categoryId) errors.categoryId = 'Elige una categoría.'
  if (!Number.isInteger(form.price) || form.price < 1) errors.price = 'El precio debe ser mayor que $ 0.'
  if (form.imageUrl && !/^(https?:\/\/\S+|\/(?!\/)[\w\-./]+)$/.test(form.imageUrl.trim())) errors.imageUrl = 'Usa una URL completa o una ruta como /fotos/comal/margarita.webp.'
  return Object.keys(errors).length === 0
}

async function save() {
  if (!validate()) {
    general.value = 'Revisa los campos marcados.'
    return
  }
  saving.value = true
  const body = {
    categoryId: form.categoryId, name: form.name.trim(), description: form.description.trim() || null,
    allergens: form.allergens.split(',').map((a) => a.trim()).filter(Boolean), price: form.price, taxCode: form.taxCode,
    ...((onlyStation.value ?? form.stationId) ? { stationId: onlyStation.value ?? form.stationId } : {}), imageUrl: form.imageUrl.trim() || null, sort: form.sort,
    sku: form.sku.trim() || null, isAvailable: form.isAvailable, portionsLeft: form.limited ? form.portionsLeft : null, isDaily: form.isDaily,
    modifierGroupIds: form.modifierGroupIds
  }
  try {
    if (props.product) await send('PATCH', `/api/admin/products/${props.product.id}`, body)
    else await send('POST', '/api/admin/products', body)
    toast.success(props.product ? 'Plato actualizado.' : 'Plato creado.')
    open.value = false
    emit('saved')
  } catch (e) {
    const err = toApiError(e)
    if (err.code === 'station_required') {
      errors.stationId = 'Esta categoría no tiene estación: elige una.'
      general.value = 'Falta la estación (barra o cocina).'
    } else fromServer(err)
  } finally {
    saving.value = false
  }
}
function toggleGroup(id: string, on: boolean) {
  form.modifierGroupIds = on ? [...form.modifierGroupIds, id] : form.modifierGroupIds.filter((g) => g !== id)
}
const activeGroups = computed(() => props.groups.filter((g) => g.active))
</script>

<template>
  <UiSheet v-model:open="open" side="right" :title="product ? 'Editar producto' : 'Nuevo producto'" :description="product ? product.name : 'Completa lo básico; lo demás puedes ajustarlo después.'">
    <form id="product-form" class="flex flex-col gap-4 pb-4" novalidate @submit.prevent="save">
      <UiBanner v-if="general" tone="danger" icon="circle-alert" :title="general" compact />
      <UiField label="Nombre" required :error="errors.name"><UiInput v-model="form.name" maxlength="80" autocomplete="off" /></UiField>
      <UiField label="Categoría" required :error="errors.categoryId">
        <UiSelect v-model="form.categoryId" placeholder="Elige una categoría" :options="categories.filter((c) => c.active || c.id === form.categoryId).map((c) => ({ value: c.id, label: c.name }))" />
      </UiField>
      <UiField label="Precio (COP, con impuesto incluido)" required :error="errors.price"><UiNumberInput v-model="form.price" :min="0" :step="500" money /></UiField>
      <div class="grid grid-cols-2 gap-3">
        <UiField label="Impuesto"><UiSelect v-model="form.taxCode" :options="TAX" /></UiField>
        <UiField v-if="!onlyStation" label="Estación" hint="Vacío: la de la categoría" :error="errors.stationId">
          <UiSelect v-model="form.stationId" :options="[{ value: '', label: 'Según categoría' }, ...stations.map((s) => ({ value: s.id, label: s.name }))]" />
        </UiField>
      </div>
      <UiField label="Descripción" hint="Se ve en la carta del cliente" :error="errors.description"><UiTextarea v-model="form.description" :rows="3" :maxlength="300" /></UiField>
      <UiField label="Alérgenos" hint="Separados por coma. Ej.: lácteos, gluten"><UiInput v-model="form.allergens" /></UiField>
      <UiField label="Foto" hint="URL completa o ruta del sitio (/fotos/comal/margarita.webp). Sin foto se muestra el isotipo." :error="errors.imageUrl">
        <UiInput v-model="form.imageUrl" maxlength="500" placeholder="/fotos/comal/margarita.webp" />
      </UiField>
      <img v-if="form.imageUrl && !errors.imageUrl" :src="form.imageUrl" alt="Vista previa de la foto" class="h-32 w-full rounded-card border border-line object-cover" >
      <div class="grid grid-cols-2 gap-3">
        <UiField label="Orden en la categoría"><UiNumberInput v-model="form.sort" :min="0" /></UiField>
        <UiField label="Código interno (SKU)"><UiInput v-model="form.sku" maxlength="30" /></UiField>
      </div>
      <div class="flex flex-col gap-2 rounded-card border border-line p-3">
        <UiSwitch v-model="form.isDaily" label="Plato del día" />
        <p class="text-sm text-ink-muted">Se muestra con la etiqueta «Del día» en la carta y en la app de mesera.</p>
      </div>
      <div class="flex flex-col gap-2 rounded-card border border-line p-3">
        <UiSwitch v-model="form.limited" label="Limitar porciones del día" />
        <UiField v-if="form.limited" label="Porciones disponibles" hide-label><UiNumberInput v-model="form.portionsLeft" :min="0" :max="999" /></UiField>
      </div>
      <fieldset class="rounded-card border border-line p-3">
        <legend class="px-1 text-sm font-bold">Grupos de modificadores</legend>
        <p v-if="!activeGroups.length" class="text-sm text-ink-muted">Todavía no hay grupos. Créalos en Modificadores.</p>
        <label v-for="g in activeGroups" :key="g.id" class="flex min-h-tap cursor-pointer items-center gap-3 text-[15px]">
          <input type="checkbox" class="size-5 accent-[var(--action)]" :checked="form.modifierGroupIds.includes(g.id)" @change="toggleGroup(g.id, ($event.target as HTMLInputElement).checked)" >
          <span>{{ g.name }} <span class="text-sm text-ink-muted">({{ g.minSelect }} a {{ g.maxSelect }})</span></span>
        </label>
      </fieldset>
      <UiSwitch v-model="form.isAvailable" label="Disponible en la carta" />
    </form>
    <template #footer>
      <UiButton type="submit" form="product-form" block size="lg" :loading="saving" loading-text="Guardando…" icon="check">{{ product ? 'Guardar cambios' : 'Crear plato' }}</UiButton>
    </template>
  </UiSheet>
</template>
