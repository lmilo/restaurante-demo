<script setup lang="ts">
/**
 * Importar la carta desde un CSV, en tres pasos: elegir archivo, vista previa (sin escribir nada) e importar.
 * El servidor vuelve a revisar todo al importar; la vista previa es solo para que la persona decida.
 */
const MAX_BYTES = 256 * 1024
const MAX_ERROR_ROWS = 50
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ imported: [] }>()

const { api, toApiError } = useApi()
const toast = useToast()
const fileInput = ref<HTMLInputElement | null>(null)
const file = ref<File | null>(null)
const plan = ref<ImportPlanView | null>(null)
const updateExisting = ref(false)
const checking = ref(false)
const importing = ref(false)
const problem = ref<string | null>(null)

interface ImportPlanView {
  rows: { line: number; status: string; errors: string[]; name: string }[]
  counts: { new: number; update: number; skipDuplicate: number; error: number }
  newCategories: string[]
  hasErrors: boolean
}

// Cambiar la casilla cambia los conteos: se vuelve a pedir la vista previa
watch(updateExisting, () => { if (file.value) preview() })

watch(open, (v) => {
  if (v) return
  file.value = null
  plan.value = null
  problem.value = null
  updateExisting.value = false
})

function form(f: File) {
  const body = new FormData()
  body.append('file', f)
  return body
}
const query = () => ({ updateExisting: updateExisting.value ? '1' : '0' })

async function preview() {
  if (!file.value) return
  checking.value = true
  problem.value = null
  try {
    plan.value = (await api('/api/admin/menu/import', { method: 'POST', body: form(file.value), query: { ...query(), dryRun: '1' }, toast: false })) as unknown as ImportPlanView
  } catch (e) {
    plan.value = null
    problem.value = toApiError(e).message
  } finally {
    checking.value = false
  }
}

async function onPicked(e: Event) {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  plan.value = null
  if (f.size > MAX_BYTES) {
    file.value = null
    problem.value = 'El archivo pesa más de 256 KB. Divide la carta en dos archivos.'
    return
  }
  file.value = f
  await preview()
}

const errorRows = computed(() => (plan.value?.rows ?? []).filter((r) => r.status === 'error'))
const toImport = computed(() => (plan.value?.counts.new ?? 0) + (plan.value?.counts.update ?? 0))
const canImport = computed(() => !!plan.value && !plan.value.hasErrors && toImport.value > 0 && !checking.value)

async function doImport() {
  if (!file.value || !canImport.value) return
  importing.value = true
  problem.value = null
  try {
    await api('/api/admin/menu/import', { method: 'POST', body: form(file.value), query: query(), toast: false })
    toast.success(toImport.value === 1 ? 'Se importó 1 producto.' : `Se importaron ${toImport.value} productos.`)
    open.value = false
    emit('imported')
  } catch (e) {
    problem.value = toApiError(e).message
  } finally {
    importing.value = false
  }
}
</script>

<template>
  <UiSheet v-model:open="open" side="right" title="Importar carta desde CSV" description="Sube un archivo de Excel guardado como CSV. Antes de importar vas a ver qué va a pasar.">
    <div class="flex flex-col gap-5 pt-1">
      <section aria-labelledby="imp-step1" class="flex flex-col gap-2">
        <h3 id="imp-step1" class="text-[15px] font-bold">1. Elige el archivo</h3>
        <p class="text-sm text-ink-muted">En Excel: Archivo › Guardar como › CSV. Columnas obligatorias: categoria, nombre y precio. Opcionales: impuesto (INC8, IVA19 o EXCL), estacion, descripcion y sku.</p>
        <div class="flex flex-wrap items-center gap-2">
          <input ref="fileInput" type="file" accept=".csv,text/csv" class="sr-only" tabindex="-1" aria-labelledby="imp-step1" @change="onPicked" >
          <UiButton variant="secondary" icon="upload" :loading="checking" loading-text="Revisando…" @click="fileInput?.click()">{{ file ? 'Elegir otro archivo' : 'Elegir archivo' }}</UiButton>
          <a href="/api/admin/menu/import-template" download="plantilla-carta.csv" class="inline-flex min-h-tap items-center gap-1.5 rounded-control px-2 text-[15px] font-bold text-action underline focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none">
            <Icon name="lucide:download" class="size-4" aria-hidden="true" /> Descargar plantilla
          </a>
        </div>
        <p v-if="file" class="text-sm text-ink-muted">Archivo: <span class="font-semibold text-ink">{{ file.name }}</span></p>
      </section>

      <UiBanner v-if="problem" tone="danger" title="No se pudo leer el archivo." :description="problem" />

      <section v-if="plan" aria-labelledby="imp-step2" class="flex flex-col gap-3">
        <h3 id="imp-step2" class="text-[15px] font-bold">2. Revisa lo que va a pasar</h3>
        <dl class="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          <div class="rounded-control border border-line p-2"><dd class="tabular text-xl font-extrabold">{{ plan.counts.new }}</dd><dt class="text-sm text-ink-muted">Nuevos</dt></div>
          <div class="rounded-control border border-line p-2"><dd class="tabular text-xl font-extrabold">{{ plan.counts.update }}</dd><dt class="text-sm text-ink-muted">Se actualizan</dt></div>
          <div class="rounded-control border border-line p-2"><dd class="tabular text-xl font-extrabold">{{ plan.counts.skipDuplicate }}</dd><dt class="text-sm text-ink-muted">Ya existen, se saltan</dt></div>
          <div :class="['rounded-control border p-2', plan.counts.error ? 'border-danger text-danger-fg' : 'border-line']"><dd class="tabular text-xl font-extrabold">{{ plan.counts.error }}</dd><dt class="text-sm">Con error</dt></div>
        </dl>
        <p v-if="plan.newCategories.length" class="text-sm text-ink-muted">Se crean {{ plan.newCategories.length === 1 ? 'la categoría' : 'las categorías' }}: <span class="font-semibold text-ink">{{ plan.newCategories.join(', ') }}</span>.</p>
        <UiSwitch v-model="updateExisting" label="Actualizar precio de los productos que ya existen" />

        <template v-if="errorRows.length">
          <UiBanner tone="danger" :title="errorRows.length === 1 ? 'Hay 1 fila con error.' : `Hay ${errorRows.length} filas con error.`" description="Corrígelas en el archivo y vuelve a elegirlo. Mientras haya errores no se puede importar." />
          <div class="overflow-x-auto rounded-control border border-line">
            <table class="w-full text-left text-sm">
              <caption class="sr-only">Filas con error</caption>
              <thead><tr class="border-b border-line-strong text-ink-muted"><th scope="col" class="px-3 py-2 font-bold">Línea</th><th scope="col" class="px-3 py-2 font-bold">Motivo</th></tr></thead>
              <tbody>
                <tr v-for="r in errorRows.slice(0, MAX_ERROR_ROWS)" :key="r.line" class="border-b border-line last:border-0 align-top">
                  <td class="tabular px-3 py-2 font-bold">{{ r.line }}</td>
                  <td class="px-3 py-2">{{ r.errors.join(' ') }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="errorRows.length > MAX_ERROR_ROWS" class="text-sm text-ink-muted">Y {{ errorRows.length - MAX_ERROR_ROWS }} más. Corrige estas primero.</p>
        </template>
        <p v-else-if="!toImport" class="text-sm font-semibold">No hay nada para importar: todos los productos ya existen.</p>
      </section>
    </div>

    <template #footer>
      <UiButton block size="lg" :disabled="!canImport" :loading="importing" loading-text="Importando…" @click="doImport">
        {{ canImport ? (toImport === 1 ? 'Importar 1 producto' : `Importar ${toImport} productos`) : 'Importar' }}
      </UiButton>
    </template>
  </UiSheet>
</template>
