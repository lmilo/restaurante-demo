<script setup lang="ts">
/**
 * Pinta la cola de useToast(). Va una sola vez en app.vue. Dos regiones vivas: 'polite' para
 * avisos y 'assertive' para errores de envío (LAYOUT.md §Accesibilidad).
 */
import type { Toast } from '~/composables/useToast'

const { toasts, dismiss, offset, atTop } = useToast()

const ICONS: Record<Toast['variant'], string> = {
  neutral: 'info',
  success: 'circle-check',
  warning: 'triangle-alert',
  danger: 'circle-alert',
  info: 'info'
}

const TONES: Record<Toast['variant'], string> = {
  // Neutro oscuro sobre cualquier superficie: el "Recogido · Deshacer" de LAYOUT.md
  neutral: 'bg-[var(--piedra-900)] text-[var(--piedra-50)] border-transparent',
  success: 'bg-success-bg text-success-fg border-l-success',
  warning: 'bg-warning-bg text-warning-fg border-l-warning',
  danger: 'bg-danger-bg text-danger-fg border-l-danger',
  info: 'bg-info-bg text-info-fg border-l-info'
}

const polite = computed(() => toasts.value.filter((t) => t.variant !== 'danger'))
const assertive = computed(() => toasts.value.filter((t) => t.variant === 'danger'))

async function runAction(t: Toast) {
  dismiss(t.id)
  await t.action?.onClick()
}
</script>

<template>
  <div
    class="pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4"
    :style="atTop ? { top: 'calc(16px + env(safe-area-inset-top))' } : { bottom: `calc(${offset}px + env(safe-area-inset-bottom))` }"
  >
    <template v-for="region in [{ items: assertive, live: 'assertive' }, { items: polite, live: 'polite' }]" :key="region.live">
      <div :aria-live="region.live as 'polite' | 'assertive'" role="status" class="flex w-full max-w-[440px] flex-col gap-2">
        <div
          v-for="t in region.items"
          :key="t.id"
          :class="[
            'pointer-events-auto flex min-h-14 items-center gap-3 rounded-control border-l-[6px] py-2 pl-3 pr-2 shadow-md',
            'animate-[toast-in_var(--dur-base)_var(--ease-out)] cocina:shadow-none',
            TONES[t.variant]
          ]"
        >
          <Icon :name="`lucide:${t.icon ?? ICONS[t.variant]}`" class="size-5 shrink-0" aria-hidden="true" />
          <div class="min-w-0 flex-1 py-1">
            <p class="text-[15px] font-bold leading-snug">{{ t.title }}</p>
            <p v-if="t.description" class="mt-0.5 text-sm leading-snug opacity-90">{{ t.description }}</p>
          </div>
          <button
            v-if="t.action"
            type="button"
            :class="[
              'min-h-11 shrink-0 rounded-control px-3 text-[15px] font-black focus-visible:outline-2',
              t.variant === 'neutral' ? 'text-[var(--talavera-300)] hover:bg-white/10' : 'underline underline-offset-2 hover:bg-black/5'
            ]"
            @click="runAction(t)"
          >
            {{ t.action.label }}
          </button>
          <button
            v-else
            type="button"
            class="inline-flex size-11 shrink-0 items-center justify-center rounded-control opacity-80 hover:opacity-100"
            aria-label="Cerrar aviso"
            @click="dismiss(t.id)"
          >
            <Icon name="lucide:x" class="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </template>
  </div>
</template>
