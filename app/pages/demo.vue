<script setup lang="ts">
/**
 * Modo presentación (LAYOUT.md §Modo presentación, PROPUESTA §4.7): la app real en marcos
 * (celular de mesera, TV de cocina, celular del cliente; caja, dashboard y admin en el centro
 * por pestañas) con el guion paso a paso, «Hacerlo por mí», «Automático» y reinicio.
 *
 * La página compone: escenario y sesión por marco en `useDemoStage`, guion y Automático en
 * `useDemoScript`. Aquí queda solo el teclado, la pantalla completa y el reinicio.
 */
import { FRAME_ICON, FRAME_LABEL, FRAME_WHERE, type FrameId } from '~/composables/demo/script'
import { FRAME_IDS, NATIVE, columnOf, useDemoStage } from '~/composables/demo/useDemoStage'
import { useDemoScript } from '~/composables/demo/useDemoScript'

definePageMeta({ layout: false, roles: PAGE_ROLES.demo, demoOnly: true })
useHead({ title: 'Demo en vivo', htmlAttrs: { 'data-surface': 'staff' } })

const { api } = useApi()
const toast = useToast()
const brand = useTenantBrand()

const stage = ref<HTMLElement | null>(null)
const { setup, setupError, modules, layout, loadFrames, srcFor, frameName, center, focus, mounted, boxes, visible, showCenter, focusFrame: focusColumn } = useDemoStage(stage)

/** Una recarga por marco (tras reiniciar) cambia la key del iframe */
const reloadKey = ref(0)
const loaded = reactive<Record<FrameId, boolean>>({ mesera: false, cocina: false, cliente: false, caja: false, dashboard: false, admin: false })
const iframes = new Map<FrameId, HTMLIFrameElement>()

const script = useDemoScript(iframes, modules, {
  onStep: (c, frame) => {
    showCenter(c)
    if (focus.value) focus.value = columnOf(frame)
  }
})
const { SCRIPT, stepIndex, step, ctx, running, auto, done } = script

watch(setup, (s) => {
  if (s?.table) {
    ctx.tableId = s.table.id
    ctx.tableLabel = s.table.label
  }
})

// ── enfocar y pantalla completa ──────────────────────────────────────
const menuOpen = ref(false)
const isFullscreen = ref(false)
function focusFrame(id: FrameId | null) {
  menuOpen.value = false
  focusColumn(id)
}
async function toggleFullscreen(force?: boolean) {
  const want = force ?? !document.fullscreenElement
  try {
    if (want && !document.fullscreenElement) await document.documentElement.requestFullscreen()
    else if (!want && document.fullscreenElement) await document.exitFullscreen()
  } catch {
    // El navegador negó la pantalla completa (sin gesto del usuario): la demo sigue en ventana
  }
}
function focusFullscreen(id: FrameId) {
  focusFrame(id)
  void toggleFullscreen(true)
}

// ── reiniciar ─────────────────────────────────────────────────────────
const resetOpen = ref(false)
const resetting = ref(false)
async function resetReq() {
  const r = await api('/api/demo/reset', { method: 'POST' })
  return r
}
async function resetDemo() {
  resetting.value = true
  script.stopAuto()
  try {
    // El reinicio revoca los tokens de marco: los nuevos vienen en la respuesta
    const r = await resetReq()
    setup.value = { frames: r.frames, table: r.table, modules: r.modules }
    script.restart()
    focus.value = null
    for (const id of FRAME_IDS) loaded[id] = false
    // Los marcos ya recargan con `demo.reset`; esto cubre al que estuviera desconectado
    reloadKey.value++
    await script.go(0)
    resetOpen.value = false
    toast.success('Demo reiniciada: datos de ejemplo restaurados')
  } catch {
  } finally {
    resetting.value = false
  }
}

// Un marco con el token vencido (2 h) o revocado avisa: tokens nuevos y se recargan todos
let renewing = false
async function onFrameMessage(e: MessageEvent) {
  if (e.origin !== window.location.origin || (e.data as { type?: string })?.type !== 'demo:expired' || renewing) return
  renewing = true
  try {
    await loadFrames()
    for (const id of FRAME_IDS) loaded[id] = false
    reloadKey.value++
  } finally {
    setTimeout(() => (renewing = false), 5000)
  }
}

// ── teclado ───────────────────────────────────────────────────────────
function onKey(e: KeyboardEvent) {
  if (resetOpen.value || e.metaKey || e.ctrlKey || e.altKey) return
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
  if (e.key === 'ArrowRight') script.next()
  else if (e.key === 'ArrowLeft') script.prev()
  else if (e.key === 'Escape') {
    menuOpen.value = false
    focus.value = null
  } else if (e.key === 'f' || e.key === 'F') void toggleFullscreen()
  else if (e.key === 'a' || e.key === 'A') void script.toggleAuto()
  else {
    const item = layout.value.focusItems.find((x) => x.key === e.key)
    if (item) focusFrame(focus.value === columnOf(item.id) && visible(item.id) ? null : item.id)
  }
}
function onFullscreen() {
  isFullscreen.value = !!document.fullscreenElement
}
function onDocClick(e: MouseEvent) {
  if (menuOpen.value && !(e.target as HTMLElement).closest('[data-focus-menu]')) menuOpen.value = false
}
onMounted(() => {
  void loadFrames()
  window.addEventListener('keydown', onKey)
  window.addEventListener('message', onFrameMessage)
  document.addEventListener('fullscreenchange', onFullscreen)
  document.addEventListener('click', onDocClick)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('message', onFrameMessage)
  document.removeEventListener('fullscreenchange', onFullscreen)
  document.removeEventListener('click', onDocClick)
})

const ring = computed(() => {
  const id = step.value.frame
  const b = boxes.value[id]
  return b && visible(id) ? b : null
})
const progress = computed(() => ((stepIndex.value + 1) / SCRIPT.value.length) * 100)
</script>

<template>
  <div class="demo">
    <!-- Barra superior: marca, paso del guion y controles -->
    <header class="demo-bar">
      <div class="demo-brand">
        <img src="/brand/isotipo.svg" alt="" class="demo-brand-logo" >
        <span class="demo-brand-name">{{ brand.name.value }}</span>
        <span class="demo-live"><span class="demo-live-dot" aria-hidden="true" />Demo en vivo</span>
      </div>

      <nav class="demo-step" aria-label="Guion">
        <button type="button" class="demo-icon-btn" :disabled="stepIndex === 0" aria-label="Paso anterior" title="Paso anterior (←)" @click="script.prev">
          <Icon name="lucide:chevron-left" class="size-5" aria-hidden="true" />
        </button>
        <p class="demo-step-text" aria-live="polite">
          <span class="demo-step-n">Paso {{ stepIndex + 1 }} de {{ SCRIPT.length }}</span>
          <span class="demo-step-title">{{ step.title }}</span>
        </p>
        <span class="demo-step-bar" aria-hidden="true"><span :style="{ width: `${progress}%` }" /></span>
      </nav>

      <div class="demo-actions">
        <button type="button" class="demo-btn demo-btn-accent" :disabled="stepIndex === SCRIPT.length - 1" title="Siguiente paso (→)" @click="script.next">
          Siguiente paso<Icon name="lucide:arrow-right" class="size-[18px]" aria-hidden="true" />
        </button>
        <button type="button" class="demo-btn" :aria-pressed="auto" title="Automático (A)" @click="script.toggleAuto">
          <Icon :name="auto ? 'lucide:pause' : 'lucide:play'" class="size-[18px]" aria-hidden="true" />{{ auto ? 'Pausar' : 'Automático' }}
        </button>
        <div class="relative" data-focus-menu>
          <button type="button" class="demo-btn" :aria-expanded="menuOpen" aria-haspopup="menu" @click="menuOpen = !menuOpen">
            <Icon name="lucide:maximize" class="size-[18px]" aria-hidden="true" />Pantalla completa
            <Icon name="lucide:chevron-down" class="size-4 opacity-70" aria-hidden="true" />
          </button>
          <div v-if="menuOpen" class="demo-menu" role="menu">
            <p class="demo-menu-head">Enfocar un rol</p>
            <button v-for="it in layout.focusItems" :key="it.id" type="button" role="menuitem" class="demo-menu-item" @click="focusFullscreen(it.id)">
              <Icon :name="`lucide:${FRAME_ICON[it.id]}`" class="size-[18px]" aria-hidden="true" />
              <span class="flex-1">{{ FRAME_LABEL[it.id] }}</span>
              <kbd>{{ it.key }}</kbd>
            </button>
            <hr class="demo-menu-sep" >
            <button type="button" role="menuitem" class="demo-menu-item" @click="focusFrame(null); toggleFullscreen(true)">
              <Icon name="lucide:columns-3" class="size-[18px]" aria-hidden="true" /><span class="flex-1">Los tres marcos</span><kbd>Esc</kbd>
            </button>
            <button type="button" role="menuitem" class="demo-menu-item" @click="menuOpen = false; toggleFullscreen()">
              <Icon :name="isFullscreen ? 'lucide:minimize' : 'lucide:monitor'" class="size-[18px]" aria-hidden="true" />
              <span class="flex-1">{{ isFullscreen ? 'Salir de pantalla completa' : 'Solo pantalla completa' }}</span><kbd>F</kbd>
            </button>
          </div>
        </div>
        <button type="button" class="demo-btn demo-btn-light" @click="resetOpen = true">
          <Icon name="lucide:rotate-ccw" class="size-[18px]" aria-hidden="true" />Reiniciar demo
        </button>
      </div>
    </header>

    <!-- Qué hacer y dónde -->
    <section class="demo-strip" aria-label="Instrucción del paso">
      <span class="demo-where"><Icon :name="`lucide:${FRAME_ICON[step.frame]}`" class="size-[18px]" aria-hidden="true" />{{ FRAME_WHERE[step.frame] }}</span>
      <p class="demo-instruction">{{ step.instruction }}</p>
      <button v-if="step.action" type="button" class="demo-btn demo-btn-ghost" :disabled="running || auto" @click="script.runStep">
        <Icon :name="running ? 'lucide:loader-circle' : done.has(stepIndex) ? 'lucide:check' : 'lucide:wand-sparkles'" :class="['size-[18px]', running && 'animate-spin']" aria-hidden="true" />
        {{ running ? 'Haciéndolo…' : done.has(stepIndex) ? 'Hecho' : 'Hacerlo por mí' }}
      </button>
    </section>

    <!-- Escenario -->
    <main ref="stage" class="demo-stage">
      <p v-if="setupError" class="demo-error" role="alert">
        {{ setupError }}
        <button type="button" class="demo-btn demo-btn-light" @click="loadFrames">Reintentar</button>
      </p>
      <template v-if="setup">
        <template v-for="id in layout.frameIds" :key="id">
          <div
            v-if="mounted[id] && boxes[id]"
            class="demo-frame"
            :class="[`is-${NATIVE[id].kind}`, !visible(id) && 'is-hidden', id === 'cocina' && 'is-readonly']"
            :style="{ transform: `translate(${boxes[id]!.x}px, ${boxes[id]!.y}px)`, width: `${boxes[id]!.w}px`, height: `${boxes[id]!.h}px` }"
            :aria-hidden="!visible(id)"
          >
            <button type="button" class="demo-label" :class="step.frame === id && 'is-active'" :title="`Enfocar ${FRAME_LABEL[id]}`" @click="focusFrame(focus === columnOf(id) ? null : id)">
              {{ frameName(id) }}
              <Icon :name="focus === columnOf(id) ? 'lucide:minimize-2' : 'lucide:maximize-2'" class="size-3.5 opacity-70" aria-hidden="true" />
            </button>
            <div
              class="demo-device"
              :style="{
                width: `${NATIVE[id].w + 2 * NATIVE[id].bezel}px`,
                height: `${NATIVE[id].h + 2 * NATIVE[id].bezel}px`,
                padding: `${NATIVE[id].bezel}px`,
                borderRadius: `${NATIVE[id].radius}px`,
                transform: `scale(${boxes[id]!.k})`
              }"
            >
              <iframe
                :key="`${id}-${reloadKey}`"
                :ref="(el) => el && iframes.set(id, el as HTMLIFrameElement)"
                :name="`demo-${id}`"
                :src="srcFor(id)"
                :title="FRAME_WHERE[id]"
                :tabindex="visible(id) && id !== 'cocina' ? 0 : -1"
                :style="{ width: `${NATIVE[id].w}px`, height: `${NATIVE[id].h}px`, borderRadius: `${Math.max(NATIVE[id].radius - NATIVE[id].bezel, 4)}px` }"
                @load="loaded[id] = true"
              />
              <div v-if="!loaded[id]" class="demo-loading" :style="{ inset: `${NATIVE[id].bezel}px`, borderRadius: `${Math.max(NATIVE[id].radius - NATIVE[id].bezel, 4)}px` }">
                <Icon name="lucide:loader-circle" class="size-12 animate-spin" aria-hidden="true" />
              </div>
            </div>
          </div>
        </template>
        <div
          v-if="ring"
          class="demo-ring"
          :style="{ transform: `translate(${ring.x - 7}px, ${ring.y - 7}px)`, width: `${ring.w + 14}px`, height: `${ring.h + 14}px`, borderRadius: `${NATIVE[step.frame].radius * ring.k + 7}px` }"
          aria-hidden="true"
        >
          <span class="demo-ring-tag"><Icon name="lucide:pointer" class="size-4" />Aquí</span>
        </div>
      </template>
    </main>

    <!-- Pestañas del marco central y atajos -->
    <footer class="demo-foot">
      <div class="demo-tabs" role="tablist" aria-label="Marco central">
        <button
          v-for="c in layout.centers"
          :key="c.id"
          type="button"
          role="tab"
          class="demo-tab"
          :aria-selected="center === c.id"
          @click="showCenter(c.id)"
        >
          <Icon :name="`lucide:${FRAME_ICON[c.id]}`" class="size-4" aria-hidden="true" />{{ FRAME_LABEL[c.id] }}
        </button>
      </div>
      <p class="demo-keys">
        <kbd>←</kbd><kbd>→</kbd> pasos · <kbd>1</kbd>–<kbd>{{ layout.focusItems.length }}</kbd> enfocar · <kbd>Esc</kbd> ver todo · <kbd>A</kbd> automático · <kbd>F</kbd> pantalla completa
      </p>
      <p class="demo-local"><Icon name="lucide:laptop" class="size-4" aria-hidden="true" />Corre en este equipo · datos ficticios</p>
    </footer>

    <div class="demo-narrow" role="alert">
      <Icon name="lucide:monitor" class="size-10" aria-hidden="true" />
      <p>El modo presentación necesita al menos 1366×768.</p>
      <p class="text-sm opacity-80">Abre esta página en un portátil o proyector, o usa cada rol por separado.</p>
    </div>

    <UiDialog v-model:open="resetOpen" title="¿Reiniciar la demo?" description="Se borran los pedidos de la demo y vuelven los datos de ejemplo. Tarda unos segundos.">
      <template #footer="{ close }">
        <UiButton variant="secondary" @click="close">Cancelar</UiButton>
        <UiButton variant="danger" icon="rotate-ccw" :loading="resetting" loading-text="Reiniciando" @click="resetDemo">Reiniciar demo</UiButton>
      </template>
    </UiDialog>
  </div>
</template>

<style scoped>
/* Escenario oscuro y neutro (LAYOUT.md): los marcos claro, oscuro y crema se leen con su propio color */
.demo {
  --stage-bg: #2a2622;
  --stage-raised: #3a352f;
  --stage-raised-hover: #47413a;
  --stage-line: #4d463f;
  --stage-ink: #f5f0e8;
  --stage-muted: #c4bbaf;
  --stage-accent: var(--pola-500);
  --stage-accent-hover: var(--pola-300);
  --stage-on-accent: var(--tinta);
  --bezel: #0e0c0b;
  position: fixed;
  inset: 0;
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr) auto;
  gap: clamp(8px, 1vh, 14px);
  padding: clamp(10px, 1.3vw, 24px) clamp(12px, 1.6vw, 30px) clamp(8px, 1vh, 14px);
  background: var(--stage-bg);
  color: var(--stage-ink);
  font-family: var(--font-sans);
  overflow: hidden;
}

.demo-bar { display: flex; align-items: center; gap: clamp(10px, 1.2vw, 20px); min-width: 0; }
.demo-brand { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
.demo-brand-logo { height: 32px; width: 32px; }
.demo-brand-name { font-weight: 800; letter-spacing: .06em; text-transform: uppercase; font-size: 15px; }
.demo-live { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--stage-muted); border-left: 1px solid var(--stage-line); padding-left: 10px; }
.demo-live-dot { width: 8px; height: 8px; border-radius: 99px; background: #e5484d; animation: live 2s ease-in-out infinite; }
@keyframes live { 50% { opacity: .35; } }

.demo-step { position: relative; display: flex; align-items: center; gap: 6px; flex: 1 1 auto; min-width: 0; background: var(--stage-raised); border-radius: 999px; padding: 4px 16px 4px 4px; overflow: hidden; }
.demo-step-text { display: flex; align-items: baseline; gap: 10px; min-width: 0; font-size: clamp(14px, 1vw, 17px); }
.demo-step-n { flex-shrink: 0; font-weight: 800; color: var(--stage-accent); font-variant-numeric: tabular-nums; }
.demo-step-title { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.demo-step-bar { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: transparent; }
.demo-step-bar > span { display: block; height: 100%; background: var(--stage-accent); transition: width var(--dur-base) ease-out; }

.demo-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.demo-btn {
  display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 14px; border-radius: 10px;
  background: var(--stage-raised); color: var(--stage-ink); font-weight: 700; font-size: 14px; white-space: nowrap;
  transition: background-color var(--dur-fast) ease-out, transform var(--dur-fast) ease-out;
}
.demo-btn:hover:not(:disabled) { background: var(--stage-raised-hover); }
.demo-btn:active:not(:disabled) { transform: scale(.98); }
.demo-btn:disabled { opacity: .45; cursor: not-allowed; }
.demo-btn[aria-pressed='true'] { box-shadow: inset 0 0 0 2px var(--stage-accent); }
.demo-btn-accent { background: var(--stage-accent); color: var(--stage-on-accent); font-weight: 800; }
.demo-btn-accent:hover:not(:disabled) { background: var(--stage-accent-hover); }
.demo-btn-light { background: var(--stage-ink); color: var(--stage-on-accent); font-weight: 800; }
.demo-btn-light:hover:not(:disabled) { background: #fff; }
.demo-btn-ghost { background: transparent; box-shadow: inset 0 0 0 1.5px var(--stage-line); flex-shrink: 0; }
.demo-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 99px; flex-shrink: 0; color: var(--stage-ink); }
.demo-icon-btn:hover:not(:disabled) { background: var(--stage-raised-hover); }
.demo-icon-btn:disabled { opacity: .35; }
.demo :is(button, [role='tab']):focus-visible { outline: 2px solid var(--stage-accent); outline-offset: 2px; }

.demo-menu {
  position: absolute; right: 0; top: calc(100% + 8px); z-index: 50; width: 280px; padding: 6px;
  background: var(--stage-raised); border: 1px solid var(--stage-line); border-radius: 12px; box-shadow: 0 18px 40px rgb(0 0 0 / .45);
}
.demo-menu-head { padding: 8px 10px 6px; font-size: 12px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--stage-muted); }
.demo-menu-item { display: flex; width: 100%; align-items: center; gap: 10px; min-height: 40px; padding: 0 10px; border-radius: 8px; font-size: 15px; font-weight: 600; text-align: left; }
.demo-menu-item:hover { background: var(--stage-raised-hover); }
.demo-menu-sep { border: 0; border-top: 1px solid var(--stage-line); margin: 6px 4px; }
.demo kbd { display: inline-flex; align-items: center; justify-content: center; min-width: 22px; height: 22px; padding: 0 5px; border-radius: 5px; background: var(--stage-bg); color: var(--stage-muted); font: 700 12px/1 var(--font-mono); border: 1px solid var(--stage-line); }

.demo-strip { display: flex; align-items: center; gap: 14px; min-width: 0; min-height: 58px; padding: 8px; border-radius: 12px; background: color-mix(in oklch, var(--stage-raised), transparent 45%); border: 1px solid var(--stage-line); }
.demo-where { display: inline-flex; align-items: center; gap: 8px; flex-shrink: 0; height: 32px; padding: 0 12px; border-radius: 8px; background: var(--stage-accent); color: var(--stage-on-accent); font-weight: 800; font-size: 14px; }
.demo-instruction { flex: 1 1 auto; min-width: 0; font-size: clamp(14px, 1vw, 17px); line-height: 1.35; color: var(--stage-ink); }

.demo-stage { position: relative; min-height: 0; }
.demo-frame { position: absolute; left: 0; top: 0; transition: transform 320ms cubic-bezier(.2, .7, .2, 1), width 320ms cubic-bezier(.2, .7, .2, 1), height 320ms cubic-bezier(.2, .7, .2, 1); }
.demo-frame.is-hidden { visibility: hidden; pointer-events: none; }
.demo-frame.is-readonly .demo-device { pointer-events: none; }
.demo-label {
  position: absolute; left: 50%; bottom: calc(100% + 6px); transform: translateX(-50%); display: inline-flex; align-items: center; gap: 6px;
  max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 2px 8px; border-radius: 6px;
  font-size: 12px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: var(--stage-muted);
}
.demo-label:hover { color: var(--stage-ink); background: var(--stage-raised); }
.demo-label.is-active { color: var(--stage-accent); }
.demo-device { position: absolute; left: 0; top: 0; transform-origin: 0 0; background: var(--bezel); box-shadow: 0 30px 60px rgb(0 0 0 / .45), inset 0 0 0 2px #2b2724; }
.is-desk .demo-device { box-shadow: 0 24px 50px rgb(0 0 0 / .4), inset 0 0 0 1px #2b2724; }
.demo-device iframe { display: block; border: 0; background: var(--gris-50); }
.is-tv .demo-device iframe { background: #0b0a09; }
.demo-loading { position: absolute; display: flex; align-items: center; justify-content: center; color: var(--stage-muted); background: var(--stage-raised); }

.demo-ring { position: absolute; left: 0; top: 0; border: 3px solid var(--stage-accent); pointer-events: none; transition: transform 320ms cubic-bezier(.2, .7, .2, 1), width 320ms, height 320ms; animation: ring 1.8s ease-in-out infinite; }
.demo-ring-tag { position: absolute; bottom: -14px; right: 14px; display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 10px; border-radius: 99px; background: var(--stage-accent); color: var(--stage-on-accent); font-size: 13px; font-weight: 800; }
@keyframes ring { 50% { border-color: color-mix(in oklch, var(--stage-accent), transparent 55%); } }

.demo-foot { display: flex; align-items: center; gap: 16px; min-width: 0; }
.demo-tabs { display: flex; gap: 6px; }
.demo-tab { display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 16px; border-radius: 10px; background: var(--stage-raised); color: var(--stage-muted); font-weight: 700; font-size: 14px; }
.demo-tab:hover { color: var(--stage-ink); }
.demo-tab[aria-selected='true'] { background: var(--gris-50); color: var(--tinta); }
.demo-keys { margin-left: auto; display: flex; align-items: center; gap: 4px; font-size: 13px; color: var(--stage-muted); white-space: nowrap; }
.demo-local { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--stage-muted); white-space: nowrap; }

.demo-error { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; font-weight: 700; }
.demo-narrow { display: none; }
@media (max-width: 1279px) {
  .demo-narrow { position: absolute; inset: 0; z-index: 60; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 24px; text-align: center; background: var(--stage-bg); font-weight: 700; font-size: 18px; }
}
@media (max-width: 1500px) {
  .demo-keys { display: none; }
  .demo-live { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .demo-frame, .demo-ring { transition: none; }
  .demo-ring, .demo-live-dot { animation: none; }
}
</style>
