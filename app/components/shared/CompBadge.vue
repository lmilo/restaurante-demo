<script setup lang="ts">
/** Marca de cortesía en una línea: icono + «Cortesía · motivo» (nunca solo color). */
import { COMP_REASON_LABEL, type CompReason } from '~~/shared/types'

defineProps<{ reason: CompReason; by?: string | null }>()
</script>

<template>
  <span class="inline-flex max-w-full items-center gap-1 rounded-pill bg-[var(--pola-300)] px-2 py-0.5 text-xs font-extrabold text-[var(--tinta)] dark:bg-warning-bg dark:text-warning-fg">
    <Icon name="lucide:gift" class="size-3.5 shrink-0" aria-hidden="true" />
    <span class="truncate">Cortesía · {{ COMP_REASON_LABEL[reason] }}<template v-if="by"> · {{ by }}</template></span>
  </span>
</template>
