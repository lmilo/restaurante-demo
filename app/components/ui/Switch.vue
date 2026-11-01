<script setup lang="ts">
/**
 * Interruptor 52×32 (objetivo táctil 48 px con el padding). Pensado para "Agotado":
 * `tone="danger"` lo pinta rojo cuando está activo. Lleva siempre una etiqueta visible al lado.
 *
 *   <UiSwitch v-model="soldOut" tone="danger" label="Agotado" />
 */
import { SwitchRoot, SwitchThumb } from 'reka-ui'

withDefaults(defineProps<{ label: string; tone?: 'action' | 'danger'; disabled?: boolean; hideLabel?: boolean }>(), { tone: 'action' })
const model = defineModel<boolean>({ default: false })
const id = useId()
</script>

<template>
  <div class="inline-flex min-h-tap items-center gap-3">
    <SwitchRoot
      :id="id"
      v-model="model"
      :disabled="disabled"
      :class="[
        'relative inline-flex h-8 w-[52px] shrink-0 items-center rounded-pill border-2 transition-colors duration-(--dur-fast) ease-out',
        'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-60',
        'border-line-strong bg-surface-2',
        tone === 'danger' ? 'data-[state=checked]:border-danger data-[state=checked]:bg-danger' : 'data-[state=checked]:border-action data-[state=checked]:bg-action'
      ]"
    >
      <SwitchThumb
        class="block size-6 translate-x-0.5 rounded-pill bg-surface shadow-xs ring-1 ring-line-strong transition-transform duration-(--dur-fast) ease-out data-[state=checked]:translate-x-[22px] data-[state=checked]:ring-transparent"
      />
    </SwitchRoot>
    <label :for="id" :class="['text-[15px] font-bold', hideLabel && 'sr-only']">{{ label }}</label>
  </div>
</template>
