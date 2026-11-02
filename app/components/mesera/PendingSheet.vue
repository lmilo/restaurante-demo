<script setup lang="ts">
/** Pedidos guardados en este celular que aún no llegaron a cocina (cola offline). */
import type { OutboxCommand } from '~/composables/mesera/useOutbox'

defineProps<{ commands: OutboxCommand[]; syncing: boolean }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ flush: []; retry: [id: string]; discard: [id: string] }>()

const total = (c: OutboxCommand) => c.items.reduce((a, i) => a + i.qty, 0)
const names = (c: OutboxCommand) => c.items.map((i) => `${i.qty} ${c.names[i.id] ?? 'plato'}`).join(', ')
</script>

<template>
  <UiSheet v-model:open="open" title="Pedidos por enviar" description="Guardados en este celular. No los repitas: se envían una sola vez.">
    <UiEmptyState v-if="!commands.length" icon="circle-check" title="Todo enviado." description="No hay pedidos esperando conexión." />
    <ul v-else class="flex flex-col gap-3 pb-2" role="list">
      <li v-for="c in commands" :key="c.id" :class="['flex flex-col gap-2 rounded-card border-2 p-3', c.status === 'failed' ? 'border-danger bg-danger-bg/40' : 'border-dashed border-warning bg-warning-bg/40']">
        <div class="flex items-start justify-between gap-2">
          <p class="text-[17px] font-extrabold">{{ c.channel === 'llevar' ? 'Para llevar' : `Mesa ${c.label}` }} · {{ total(c) }} {{ total(c) === 1 ? 'plato' : 'platos' }}</p>
          <UiStatusBadge v-if="c.status === 'failed'" status="danger" label="No se pudo enviar" />
          <UiStatusBadge v-else status="warning" icon="clock" label="Por enviar" />
        </div>
        <p class="text-[15px] text-ink-muted">{{ names(c) }}</p>
        <p v-if="c.error" class="text-[15px] font-bold text-danger-fg">{{ c.error }}</p>
        <div v-if="c.status === 'failed'" class="flex gap-2">
          <UiButton variant="secondary" class="flex-1" @click="emit('discard', c.id)">Descartar</UiButton>
          <UiButton class="flex-1" icon="refresh-cw" @click="emit('retry', c.id)">Reintentar</UiButton>
        </div>
      </li>
    </ul>
    <template v-if="commands.some((c) => c.status === 'pending')" #footer>
      <UiButton block size="lg" icon="refresh-cw" :loading="syncing" loading-text="Enviando…" @click="emit('flush')">Reintentar ahora</UiButton>
    </template>
  </UiSheet>
</template>
