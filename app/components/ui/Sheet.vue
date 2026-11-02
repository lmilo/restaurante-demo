<script setup lang="ts">
/**
 * Hoja inferior (celular) o panel lateral (escritorio, `side="right"`, 480 px: editar en el admin
 * sin perder la lista). Modal accesible (foco atrapado, Esc cierra, devuelve el foco).
 * Se cierra con "Cerrar" (48 px) o deslizando el asa hacia abajo.
 *
 *   <UiSheet v-model:open="open" title="Tacos al pastor ×2" description="Puesto 2 · $ 36.000">
 *     …contenido con scroll…
 *     <template #footer><UiButton block size="lg">Agregar · $ 36.000</UiButton></template>
 *   </UiSheet>
 */
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'

const props = withDefaults(defineProps<{ title: string; description?: string; side?: 'bottom' | 'right'; hideClose?: boolean }>(), {
  side: 'bottom'
})
const open = defineModel<boolean>('open', { default: false })

// Una hoja inferior cubre la zona de los avisos: mientras esté abierta salen arriba (ver useToast.holdTop)
const toast = useToast()
let holding = false
function hold(on: boolean) {
  if (props.side !== 'bottom' || holding === on) return
  holding = on
  toast.holdTop(on ? 1 : -1)
}
watch(open, (v) => hold(v), { immediate: true })
onBeforeUnmount(() => hold(false))

// Deslizar hacia abajo para cerrar (solo la hoja inferior, desde el asa o el encabezado)
const dragY = ref(0)
let startY: number | null = null
function onPointerDown(e: PointerEvent) {
  if (props.side !== 'bottom') return
  startY = e.clientY
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function onPointerMove(e: PointerEvent) {
  if (startY === null) return
  dragY.value = Math.max(0, e.clientY - startY)
}
function onPointerUp() {
  if (startY === null) return
  if (dragY.value > 90) open.value = false
  startY = null
  dragY.value = 0
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="layer-overlay fixed inset-0 z-40 bg-overlay" />
      <DialogContent
        :class="[
          'fixed z-50 flex flex-col bg-surface text-ink focus:outline-none',
          side === 'bottom'
            ? 'layer-sheet inset-x-0 bottom-0 max-h-[92dvh] rounded-t-xl shadow-sheet md:inset-x-auto md:left-1/2 md:w-[560px] md:-translate-x-1/2'
            : 'layer-panel inset-y-0 right-0 w-full max-w-[480px] border-l border-line shadow-lg'
        ]"
        :style="dragY ? { transform: `translateY(${dragY}px)`, transition: 'none' } : undefined"
      >
        <div
          class="touch-none select-none px-4 pt-2.5 md:px-5"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
        >
          <div v-if="side === 'bottom'" class="mx-auto mb-2 h-[5px] w-11 rounded-pill bg-line" aria-hidden="true" />
          <div class="flex items-start justify-between gap-3 pb-3">
            <div class="min-w-0 pt-1">
              <DialogTitle class="text-xl font-extrabold leading-tight">{{ title }}</DialogTitle>
              <DialogDescription v-if="description" class="mt-0.5 text-sm text-ink-muted">{{ description }}</DialogDescription>
              <DialogDescription v-else class="sr-only">{{ title }}</DialogDescription>
            </div>
            <DialogClose v-if="!hideClose" as-child>
              <UiIconButton icon="x" label="Cerrar" class="-mr-2" />
            </DialogClose>
          </div>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 md:px-5">
          <slot />
        </div>
        <div v-if="$slots.footer" class="pb-safe border-t border-line bg-surface px-4 pt-3 md:px-5">
          <div class="pb-4"><slot name="footer" /></div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
