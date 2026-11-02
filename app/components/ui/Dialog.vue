<script setup lang="ts">
/**
 * Diálogo centrado para confirmar algo que no se deshace fácil ("Reiniciar demo", "Anular orden").
 * Para formularios largos en celular usa <UiSheet>. La confirmación de envío de la mesera es una
 * pantalla completa, no un diálogo (LAYOUT.md §Confirmación).
 *
 *   <UiDialog v-model:open="confirm" title="¿Reiniciar la demo?"
 *             description="Se borran los pedidos de la demo y vuelven los datos de ejemplo.">
 *     <template #footer="{ close }">
 *       <UiButton variant="secondary" @click="close">Cancelar</UiButton>
 *       <UiButton variant="danger" @click="reset">Reiniciar demo</UiButton>
 *     </template>
 *   </UiDialog>
 */
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'

withDefaults(defineProps<{ title: string; description?: string; size?: 'sm' | 'md' | 'lg' }>(), { size: 'sm' })
const open = defineModel<boolean>('open', { default: false })
const widths = { sm: 'max-w-[420px]', md: 'max-w-[560px]', lg: 'max-w-[760px]' }

function close() {
  open.value = false
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="layer-overlay fixed inset-0 z-40 bg-overlay" />
      <DialogContent
        :class="[
          'layer-dialog fixed left-1/2 top-1/2 z-50 w-[calc(100%-32px)] -translate-x-1/2 -translate-y-1/2',
          'max-h-[88dvh] overflow-y-auto rounded-card border border-line bg-surface p-5 text-ink shadow-lg focus:outline-none md:p-6',
          widths[size]
        ]"
      >
        <div class="flex items-start justify-between gap-3">
          <DialogTitle class="pt-1 text-xl font-extrabold leading-tight">{{ title }}</DialogTitle>
          <DialogClose as-child><UiIconButton icon="x" label="Cerrar" class="-mr-2 -mt-1" /></DialogClose>
        </div>
        <DialogDescription v-if="description" class="mt-2 text-ink-muted">{{ description }}</DialogDescription>
        <!-- Sin texto de apoyo, el lector de pantalla igual recibe una descripción (reka-ui avisa si falta) -->
        <DialogDescription v-else class="sr-only">{{ title }}</DialogDescription>
        <div v-if="$slots.default" class="mt-4"><slot :close="close" /></div>
        <div v-if="$slots.footer" class="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <slot name="footer" :close="close" />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
