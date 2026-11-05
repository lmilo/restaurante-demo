<script setup lang="ts">
import { useAdminSettings } from '~/composables/admin/useSettings'
import { useFormErrors } from '~/composables/admin/useForm'
import { FONT_PAIR_KEYS, FONT_PAIRS, brandIssues, darkenUntil, onColor, resolveFontPair, type FontPairKey } from '~~/shared/utils/brand'

definePageMeta({ layout: false, roles: PAGE_ROLES.admin, title: 'Admin' })

const settings = useAdminSettings()
const tenantBrand = useTenantBrand()
const toast = useToast()
const { api, toApiError } = useApi()
const { errors, general, clear, fromServer } = useFormErrors()
const saving = ref(false)
const MAX_LOGO_BYTES = 2 * 1024 * 1024
const uploading = ref(false)
const logoError = ref<string | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const HEX = /^#[0-9a-fA-F]{6}$/
const form = reactive({ name: '', logoUrl: '', tagline: '', primary: '#18181B', secondary: '#3F3D39', accent: '#EEEBE3', fonts: 'neutra' as FontPairKey })

function fill() {
  const b = settings.data.value?.settings.brand
  if (!b) return
  Object.assign(form, {
    name: b.name ?? '', logoUrl: b.logoUrl ?? '', tagline: b.tagline ?? '',
    primary: b.colors?.primary ?? form.primary, secondary: b.colors?.secondary ?? form.secondary, accent: b.colors?.accent ?? form.accent,
    fonts: resolveFontPair(b)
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
    form.accent.toLowerCase() !== (saved.value.colors?.accent ?? '').toLowerCase() || form.fonts !== resolveFontPair(saved.value))
)
const blocked = computed(() => issues.value.length > 0 || !validHex(form.primary) || !validHex(form.secondary) || !validHex(form.accent))

// Vista previa: colores directos (los tokens del sitio resuelven la marca en :root y no cambian aquí)
const pv = computed(() => ({
  primary: validHex(form.primary) ? form.primary : '#18181B',
  secondary: validHex(form.secondary) ? form.secondary : '#3F3D39',
  accent: validHex(form.accent) ? form.accent : '#EEEBE3',
  onSecondary: validHex(form.secondary) ? onColor(form.secondary) : '#FFFFFF',
  onAccent: validHex(form.accent) ? onColor(form.accent) : '#1C1F20'
}))

const fontCss = (key: FontPairKey) => {
  const p = FONT_PAIRS[key]
  return {
    display: { fontFamily: p.display.family, fontWeight: p.display.weight },
    script: { fontFamily: p.script.family, fontWeight: p.script.weight, fontStyle: p.script.style }
  }
}
const pvFonts = computed(() => fontCss(form.fonts))

const savedLogo = computed(() => saved.value?.logoUrl ?? null)
const logoUploaded = computed(() => /^\/api\/public\/brand\/[a-z0-9-]+\/logo\?v=[0-9a-f]{8}$/.test(savedLogo.value ?? ''))

// Subir o quitar el logo se guarda al instante; lo que el admin ya escribió en el resto del formulario no se pierde
async function refreshAfterLogo(logoUrl: string | null) {
  const keep = { ...form }
  await settings.load()
  await nextTick()
  Object.assign(form, keep, { logoUrl: logoUrl ?? '' })
  await tenantBrand.refresh()
}

async function onLogoPicked(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  logoError.value = null
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { logoError.value = 'Sube una imagen PNG, JPG o WebP. No aceptamos SVG ni GIF.'; return }
  if (file.size > MAX_LOGO_BYTES) { logoError.value = 'El logo pesa más de 2 MB. Sube uno más liviano.'; return }
  uploading.value = true
  try {
    const body = new FormData()
    body.append('file', file)
    const r = await api('/api/admin/brand/logo', { method: 'POST', body, toast: false })
    await refreshAfterLogo(r.logoUrl)
    toast.success('Logo actualizado.')
  } catch (err) {
    logoError.value = toApiError(err).message
  } finally {
    uploading.value = false
  }
}

async function removeLogo() {
  logoError.value = null
  uploading.value = true
  try {
    const r = await api('/api/admin/brand/logo', { method: 'DELETE', toast: false })
    await refreshAfterLogo(r.logoUrl)
    toast.success('Logo quitado.')
  } catch (err) {
    logoError.value = toApiError(err).message
  } finally {
    uploading.value = false
  }
}

async function save() {
  clear()
  if (!form.name.trim()) errors.name = 'Escribe el nombre del restaurante.'
  for (const k of ['primary', 'secondary', 'accent'] as const) if (!validHex(form[k])) errors[k] = 'Usa el formato #RRGGBB, por ejemplo #18181B.'
  if (form.logoUrl && form.logoUrl.trim() !== (savedLogo.value ?? '') && !/^(https?:\/\/\S+|\/(?!\/)[\w\-./]+)$/.test(form.logoUrl.trim())) errors.logoUrl = 'Usa una URL completa o una ruta como /brand/logo.svg.'
  if (Object.keys(errors).length || blocked.value) return
  saving.value = true
  try {
    // El logo solo viaja si cambió: el subido ya quedó guardado por su propio endpoint
    const logoChanged = form.logoUrl.trim() !== (savedLogo.value ?? '')
    await settings.patch({ brand: { name: form.name.trim(), ...(logoChanged ? { logoUrl: form.logoUrl.trim() || null } : {}), tagline: form.tagline.trim() || null, colors: { primary: form.primary, secondary: form.secondary, accent: form.accent }, fonts: form.fonts } })
    toast.success('Marca guardada. Ya se ve en la carta y en las pantallas del equipo.')
  } catch (e) {
    fromServer(toApiError(e))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AdminShell title="Marca" description="Nombre, logo, tipografía y colores. Los colores se validan para que el texto siga leyéndose; si uno falla, te sugerimos uno más oscuro y no se guarda hasta que pase.">
    <UiBanner v-if="settings.error.value" tone="danger" icon="circle-alert" title="No pudimos cargar la marca." description="Toca para reintentar." @click="settings.load" />
    <div v-else class="grid gap-6 xl:grid-cols-2">
      <UiCard title="Identidad">
        <UiSkeleton v-if="settings.loading.value" :lines="6" />
        <form v-else class="flex flex-col gap-4" novalidate @submit.prevent="save">
          <UiBanner v-if="general" tone="danger" icon="circle-alert" :title="general" compact />
          <UiField label="Nombre del restaurante" required :error="errors.name"><UiInput v-model="form.name" maxlength="80" autocomplete="off" /></UiField>
          <div class="flex flex-col gap-2">
            <p id="logo-label" class="text-[15px] font-bold leading-tight text-ink">Logo</p>
            <div class="flex flex-wrap items-center gap-4">
              <div class="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-control border border-line bg-surface">
                <img v-if="savedLogo" :src="savedLogo" :alt="`Logo de ${saved?.name ?? 'tu restaurante'}`" class="size-full object-contain" >
                <Icon v-else name="lucide:image" class="size-7 text-ink-muted" aria-hidden="true" />
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" tabindex="-1" aria-labelledby="logo-label" @change="onLogoPicked" >
                <UiButton variant="secondary" icon="upload" :loading="uploading" loading-text="Subiendo…" @click="fileInput?.click()">{{ savedLogo ? 'Cambiar logo' : 'Subir logo' }}</UiButton>
                <UiButton v-if="savedLogo" variant="ghost" icon="trash-2" :disabled="uploading" @click="removeLogo">Quitar logo</UiButton>
              </div>
            </div>
            <p class="text-sm text-ink-muted">PNG, JPG o WebP, hasta 2 MB. Lo ajustamos a 512 px.</p>
            <p v-if="logoError" role="alert" class="text-sm font-semibold text-danger-fg">{{ logoError }}</p>
          </div>
          <UiField label="O usa una dirección web" :hint="logoUploaded ? 'Ahora usas el logo que subiste; si escribes una dirección, la reemplaza al guardar.' : 'URL completa o ruta del sitio (/brand/logo.svg). Vacío usa solo el nombre.'" :error="errors.logoUrl"><UiInput v-model="form.logoUrl" maxlength="500" placeholder="/brand/logo.svg" /></UiField>
          <UiField label="Lema" hint="Frase corta bajo el logo en la carta pública. Vacío no muestra nada." :error="errors.tagline"><UiInput v-model="form.tagline" maxlength="60" autocomplete="off" /></UiField>
          <fieldset class="flex flex-col gap-2">
            <legend class="text-[15px] font-bold leading-tight text-ink">Tipografía</legend>
            <p class="text-sm text-ink-muted">Para el nombre del bar sin logo, el lema y los títulos y precios de la carta. La interfaz del equipo no cambia.</p>
            <div class="grid gap-2 sm:grid-cols-2">
              <label v-for="k in FONT_PAIR_KEYS" :key="k" :class="['flex cursor-pointer flex-col gap-1 rounded-control border-[1.5px] bg-surface p-3 has-[:focus-visible]:shadow-[var(--focus-ring)]', form.fonts === k ? 'border-brand' : 'border-line-strong']" :data-font-pair="k">
                <span class="flex items-center gap-2">
                  <input v-model="form.fonts" type="radio" name="fonts" :value="k" class="size-4 shrink-0 accent-[var(--color-brand)]" >
                  <span class="text-sm font-bold text-ink">{{ FONT_PAIRS[k].label }}</span>
                </span>
                <span class="truncate text-2xl leading-tight text-ink" :style="fontCss(k).script">{{ form.name || 'Tu restaurante' }}</span>
                <span class="text-[26px] leading-none text-ink" :style="fontCss(k).display">Entradas</span>
                <span class="text-sm text-ink-muted">{{ FONT_PAIRS[k].description }}</span>
              </label>
            </div>
          </fieldset>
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
              <div class="flex items-center gap-2 text-2xl leading-none" style="color: #1C1F20" :style="pvFonts.script"><span class="size-3 shrink-0 rounded-pill" :style="{ background: pv.accent }" aria-hidden="true" />{{ form.name || 'Tu restaurante' }}</div>
              <p class="mt-3 text-[28px] leading-none" :style="pvFonts.display">Entradas</p>
              <p class="mt-2 text-xl font-extrabold">Plato de la casa</p>
              <p class="text-sm" style="color: #57514A">Tortilla de maíz, piña y cilantro.</p>
              <p class="mt-2 text-2xl leading-none" :style="{ color: pv.primary, ...pvFonts.display }">$ 21.000</p>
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
