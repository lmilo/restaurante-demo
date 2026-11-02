<script setup lang="ts">
/**
 * Motivo de una cortesía (LAYOUT.md §Cortesía): cuatro chips de un toque y, con «Otro», el texto.
 * Lo usan la hoja del producto (cortesía al agregar) y CompSheet (cortesía después, mesera o caja).
 *
 *   <SharedCompPicker v-model:reason="reason" v-model:note="note" />
 */
import { COMP_REASONS, COMP_REASON_LABEL, type CompReason } from '~~/shared/types'

const reason = defineModel<CompReason | null>('reason', { default: null })
const note = defineModel<string>('note', { default: '' })

const ICON: Record<CompReason, string> = { promo: 'tag', partido: 'trophy', casa: 'gift', otro: 'pencil' }
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Motivo de la cortesía">
      <button
        v-for="r in COMP_REASONS"
        :key="r"
        type="button"
        role="radio"
        :aria-checked="reason === r"
        :class="[
          'min-h-tap flex items-center gap-2 rounded-control border-[1.5px] px-3 py-2 text-left text-[16px] font-bold transition-colors duration-(--dur-fast)',
          'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
          reason === r ? 'border-action bg-action text-on-action' : 'border-line-strong bg-surface text-ink hover:bg-surface-2'
        ]"
        :data-demo="`comp-${r}`"
        @click="reason = r"
      >
        <Icon :name="`lucide:${reason === r ? 'check' : ICON[r]}`" class="size-4 shrink-0" aria-hidden="true" />{{ COMP_REASON_LABEL[r] }}
      </button>
    </div>
    <UiInput
      v-if="reason === 'otro'"
      v-model="note"
      placeholder="¿Por qué va de cortesía?"
      aria-label="Motivo de la cortesía"
      maxlength="120"
    />
  </div>
</template>
