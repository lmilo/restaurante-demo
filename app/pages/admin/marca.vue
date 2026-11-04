<script setup lang="ts">
import { useAdminSettings } from '~/composables/admin/useSettings'
import { useFormErrors } from '~/composables/admin/useForm'
import { brandIssues, darkenUntil, onColor } from '~~/shared/utils/brand'

definePageMeta({ layout: false, roles: PAGE_ROLES.admin, title: 'Admin' })

const settings = useAdminSettings()
const toast = useToast()
const { toApiError } = useApi()
const { errors, general, clear, fromServer } = useFormErrors()
const saving = ref(false)
const HEX = /^#[0-9a-fA-F]{6}$/
const form = reactive({ name: '', logoUrl: '', tagline: '', primary: '#A8431F', secondary: '#1F4E8C', accent: '#F2B233' })

function fill() {
  const b = settings.data.value?.settings.brand
  if (!b) return
  Object.assign(form, {
    name: b.name ?? '', logoUrl: b.logoUrl ?? '', tagline: b.tagline ?? '',
    primary: b.colors?.primary ?? form.primary, secondary: b.colors?.secondary ?? form.secondary, accent: b.colors?.accent ?? form.accent
  })
}
watch(() => settings.data.value, fill, { immediate: true })

const validHex = (v: string) => HEX.test(v)
const issues = computed(() => brandIssues({ primary: form.primary, secondary: form.secondary }))
const suggestion = computed(() => ({
  primary: issues.value.includes('primary') ? darkenUntil(form.primary, '#FFFBF4') : null,
  secondary: issues.value.includes('secondary') ? darkenUntil(form.secondary, '#FFFFFF') : null
}))
const saved = computed(() => settings.data.value?.settings.brand)
const dirty = computed(() =>
  !!saved.value && (form.name !== (saved.value.name ?? '') || form.logoUrl !== (saved.value.logoUrl ?? '') || form.tagline !== (saved.value.tagline ?? '') ||
    form.primary.toLowerCase() !== (saved.value.colors?.primary ?? '').toLowerCase() || form.secondary.toLowerCase() !== (saved.value.colors?.secondary ?? '').toLowerCase() ||
    form.accent.toLowerCase() !== (saved.value.colors?.accent ?? '').toLowerCase())
)
const blocked = computed(() => issues.value.length > 0 || !validHex(form.primary) || !validHex(form.secondary) || !validHex(form.accent))

// Vista previa: colores directos (los tokens del sitio resuelven la marca en :root y no cambian aquí)
const pv = computed(() => ({
  primary: validHex(form.primary) ? form.primary : '#A8431F',
  secondary: validHex(form.secondary) ? form.secondary : '#1F4E8C',
  accent: validHex(form.accent) ? form.accent : '#F2B233',
  onSecondary: validHex(form.secondary) ? onColor(form.secondary) : '#FFFFFF',
  onAccent: validHex(form.accent) ? onColor(form.accent) : '#1C1F20'
}))

async function save() {
  clear()
  if (!form.name.trim()) errors.name = 'Escribe el nombre del restaurante.'
  for (const k of ['primary', 'secondary', 'accent'] as const) if (!validHex(form[k])) errors[k] = 'Usa el formato #RRGGBB, por ejemplo #A8431F.'
  if (form.logoUrl && !/^(https?:\/\/\S+|\/(?!\/)[\w\-./]+)$/.test(form.logoUrl.trim())) errors.logoUrl = 'Usa una URL completa o una ruta como /brand/logo.svg.'
  if (Object.keys(errors).length || blocked.value) return
  saving.value = true
  try {
    await settings.patch({ brand: { name: form.name.trim(), logoUrl: form.logoUrl.trim() || null, tagline: form.tagline.trim() || null, colors: { primary: form.primary, secondary: form.secondary, accent: form.accent } } })
    toast.success('Marca guardada. Ya se ve en la carta y en las pantallas del equipo.')
  } catch (e) {
    fromServer(toApiError(e))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AdminShell title="Marca" description="Nombre, logo y colores. Los colores se validan para que el texto siga leyéndose; si uno falla, te sugerimos uno más oscuro y no se guarda hasta que pase.">
    <UiBanner v-if="settings.error.value" tone="danger" icon="circle-alert" title="No pudimos cargar la marca." description="Toca para reintentar." @click="settings.load" />
    <div v-else class="grid gap-6 xl:grid-cols-2">
      <UiCard title="Identidad">
        <UiSkeleton v-if="settings.loading.value" :lines="6" />
        <form v-else class="flex flex-col gap-4" novalidate @submit.prevent="save">
          <UiBanner v-if="general" tone="danger" icon="circle-alert" :title="general" compact />
          <UiField label="Nombre del restaurante" required :error="errors.name"><UiInput v-model="form.name" maxlength="80" autocomplete="off" /></UiField>
          <UiField label="Logo" hint="URL completa o ruta del sitio (/brand/logo.svg). Vacío usa solo el nombre." :error="errors.logoUrl"><UiInput v-model="form.logoUrl" maxlength="500" placeholder="/brand/logo.svg" /></UiField>
          <UiField label="Lema" hint="Frase corta bajo el logo en la carta pública. Vacío no muestra nada." :error="errors.tagline"><UiInput v-model="form.tagline" maxlength="60" autocomplete="off" /></UiField>
          <fieldset class="flex flex-col gap-4">
            <legend class="sr-only">Colores</legend>
            <div v-for="c in [{ k: 'primary', label: 'Color principal', hint: 'Precios y títulos de la carta' }, { k: 'secondary', label: 'Color secundario', hint: 'Botones y acciones del equipo' }, { k: 'accent', label: 'Color de acento', hint: 'Detalles decorativos' }] as const" :key="c.k">
              <UiField :label="c.label" :hint="c.hint" :error="errors[c.k]">
                <div class="flex items-center gap-2">
                  <input type="color" :value="validHex(form[c.k]) ? form[c.k] : '#000000'" :aria-label="`Selector de ${c.label.toLowerCase()}`" class="h-tap w-14 shrink-0 cursor-pointer rounded-control border-[1.5px] border-line-strong bg-surface p-1" @input="form[c.k] = ($event.target as HTMLInputElement).value.toUpperCase()" >
                  <UiInput v-model="form[c.k]" maxlength="7" autocomplete="off" class="flex-1" :invalid="!!errors[c.k]" />
                </div>
              </UiField>
              <div v-if="c.k !== 'accent' && issues.includes(c.k)" role="alert" class="mt-2 flex flex-wrap items-center gap-3 rounded-control bg-danger-bg p-3 text-sm text-danger-fg">
                <Icon name="lucide:circle-alert" class="size-5 shrink-0" aria-hidden="true" />
                <p class="min-w-0 flex-1 font-semibold">Este color no se lee bien como texto. Prueba uno más oscuro: <span class="tabular font-bold">{{ suggestion[c.k] }}</span>.</p>
                <UiButton size="sm" variant="secondary" @click="form[c.k] = suggestion[c.k]!">Usar sugerencia</UiButton>
              </div>
            </div>
          </fieldset>
          <div class="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <UiButton type="submit" icon="check" :loading="saving" loading-text="Guardando…" :disabled="blocked || !dirty">{{ blocked ? 'Corrige el color para guardar' : dirty ? 'Guardar marca' : 'Sin cambios' }}</UiButton>
            <UiButton variant="ghost" icon="rotate-ccw" :disabled="!dirty" @click="fill(); clear()">Descartar cambios</UiButton>
          </div>
        </form>
      </UiCard>

      <UiCard title="Vista previa" subtitle="Así se ve con los colores de arriba, antes de guardar.">
        <div class="flex flex-col gap-5" aria-live="polite">
          <div>
            <p class="mb-2 text-sm font-bold text-ink-muted">Tarjeta de la carta</p>
            <div class="rounded-card border p-4" style="background: #FFFBF4; border-color: #E5D4B6; color: #1C1F20">
              <div class="flex items-center gap-2 text-sm font-bold" style="color: #1C1F20"><span class="size-3 rounded-pill" :style="{ background: pv.accent }" aria-hidden="true" />{{ form.name || 'Tu restaurante' }}</div>
              <p class="mt-2 text-xl font-extrabold">Plato de la casa</p>
              <p class="text-sm" style="color: #57514A">Tortilla de maíz, piña y cilantro.</p>
              <p class="mt-2 text-xl font-extrabold" :style="{ color: pv.primary }">$ 21.000</p>
            </div>
          </div>
          <div>
            <p class="mb-2 text-sm font-bold text-ink-muted">Botón del equipo</p>
            <button type="button" tabindex="-1" class="h-tap rounded-control px-6 text-[17px] font-bold" :style="{ background: pv.secondary, color: pv.onSecondary }">Enviar a cocina</button>
          </div>
          <div>
            <p class="mb-2 text-sm font-bold text-ink-muted">Ticket</p>
            <div class="rounded-control border border-dashed border-line-strong p-3 text-sm">
              <p class="font-extrabold" :style="{ color: pv.primary }">{{ form.name || 'Tu restaurante' }}</p>
              <p class="tabular">1 × Plato de la casa <span class="float-right font-bold">$ 24.000</span></p>
              <p class="mt-1 inline-block rounded-pill px-2 py-0.5 text-xs font-bold" :style="{ background: pv.accent, color: pv.onAccent }">Mesa 7</p>
            </div>
          </div>
          <ul class="grid gap-1 text-sm text-ink-muted" aria-label="Contraste de colores">
            <li class="flex items-center gap-2"><Icon :name="issues.includes('primary') ? 'lucide:circle-x' : 'lucide:circle-check'" :class="['size-4', issues.includes('primary') ? 'text-danger' : 'text-success']" aria-hidden="true" />Principal sobre arena: {{ issues.includes('primary') ? 'no cumple 4,5:1' : 'cumple 4,5:1' }}</li>
            <li class="flex items-center gap-2"><Icon :name="issues.includes('secondary') ? 'lucide:circle-x' : 'lucide:circle-check'" :class="['size-4', issues.includes('secondary') ? 'text-danger' : 'text-success']" aria-hidden="true" />Secundario sobre blanco: {{ issues.includes('secondary') ? 'no cumple 4,5:1' : 'cumple 4,5:1' }}</li>
          </ul>
        </div>
      </UiCard>
    </div>
  </AdminShell>
</template>
