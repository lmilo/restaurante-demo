<script setup lang="ts">
import { useWelcome } from '~/composables/admin/useWelcome'
import type { WelcomeStepId } from '~~/shared/utils/welcome'

definePageMeta({ layout: false, roles: PAGE_ROLES.admin, title: 'Admin' })
useHead({ title: 'Bienvenida' })

const welcome = useWelcome()
onMounted(() => welcome.load(true))

interface Card {
  id: WelcomeStepId
  title: string
  text: string
  icon: string
  actions: { label: string; to: string; icon: string }[]
}
const cards = computed<Card[]>(() => [
  {
    id: 'brand',
    title: 'Pon el logo y los colores de tu bar',
    text: 'Así la carta y las pantallas del equipo se ven como tu bar y no como una plantilla.',
    icon: 'palette',
    actions: [{ label: 'Ir a Marca', to: '/admin/marca', icon: 'palette' }]
  },
  {
    id: 'menu',
    title: 'Carga tu carta',
    text: 'Si ya la tienes en una hoja de cálculo, impórtala desde un CSV. Si no, créala a mano, plato por plato.',
    icon: 'book-open',
    actions: [
      { label: 'Importar desde CSV', to: '/admin', icon: 'file-up' },
      { label: 'Crear a mano', to: '/admin', icon: 'plus' }
    ]
  },
  {
    id: 'tables',
    title: welcome.qrOrdering.value ? 'Crea tus mesas e imprime los QR' : 'Crea tus mesas',
    text: welcome.qrOrdering.value
      ? 'Cada mesa tiene su QR: tus clientes lo escanean y piden desde el celular. Imprime la hoja y pégala en la mesa.'
      : 'Las mesas son las que la mesera ve en su mapa para tomar los pedidos.',
    icon: 'qr-code',
    actions: [
      { label: 'Ir a Mesas', to: '/admin/mesas', icon: 'layout-grid' },
      ...(welcome.qrOrdering.value ? [{ label: 'Hoja de QR para imprimir', to: '/admin/mesas/qr', icon: 'printer' }] : [])
    ]
  },
  {
    id: 'devices',
    title: 'Autoriza a más de tu equipo',
    text: 'Genera un código para cada celular o tablet (la barra, la cocina, la mesera) y escríbelo en ese equipo.',
    icon: 'monitor-smartphone',
    actions: [{ label: 'Autorizar equipos', to: '/admin/dispositivos', icon: 'monitor-smartphone' }]
  }
])
const rows = computed(() => (welcome.steps.value ?? []).map((s) => ({ ...s, ...cards.value.find((c) => c.id === s.id)! })))
const allDone = computed(() => !!welcome.steps.value && !welcome.pending.value)
</script>

<template>
  <AdminShell title="Bienvenida" description="Cuatro pasos para dejar tu bar listo. Se marcan solos cuando los haces.">
    <UiBanner v-if="welcome.failed.value" tone="danger" icon="circle-alert" title="No pudimos revisar tu avance." description="Toca para reintentar." @click="welcome.load(true)" />
    <div v-else-if="!welcome.steps.value" class="max-w-[720px]"><UiSkeleton :lines="6" /></div>
    <div v-else class="flex max-w-[720px] flex-col gap-4">
      <div>
        <p class="text-lg font-extrabold" aria-live="polite">{{ welcome.doneCount.value }} de {{ welcome.total.value }}</p>
        <div class="mt-2 h-2 overflow-hidden rounded-pill bg-surface-2" role="progressbar" aria-label="Pasos hechos" :aria-valuenow="welcome.doneCount.value" aria-valuemin="0" :aria-valuemax="welcome.total.value">
          <div class="h-full rounded-pill bg-action transition-[width] duration-(--dur-fast)" :style="{ width: `${(welcome.doneCount.value / welcome.total.value) * 100}%` }" />
        </div>
      </div>

      <UiBanner v-if="allDone" tone="success" icon="circle-check" title="Tu bar está listo." description="Ya puedes recibir pedidos. Mira cómo va el día en el tablero." to="/dashboard" />

      <ol class="flex flex-col gap-3" role="list">
        <li v-for="r in rows" :key="r.id">
          <UiCard>
            <div class="flex items-start gap-3">
              <span class="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-pill" :class="r.done ? 'bg-success-bg text-success-fg' : 'bg-surface-2 text-ink-muted'">
                <Icon :name="r.done ? 'lucide:check' : `lucide:${r.icon}`" class="size-5" aria-hidden="true" />
              </span>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <h3 class="text-lg font-extrabold">{{ r.title }}</h3>
                  <UiStatusBadge :status="r.done ? 'ok' : 'neutral'" :label="r.done ? 'Hecho' : 'Pendiente'" size="sm" />
                </div>
                <p class="mt-1 text-[15px] text-ink-muted">{{ r.text }}</p>
                <div class="mt-3 flex flex-wrap gap-2">
                  <UiButton v-for="(a, i) in r.actions" :key="a.label" :variant="i === 0 && !r.done ? 'primary' : 'secondary'" :icon="a.icon" :to="a.to">{{ a.label }}</UiButton>
                </div>
              </div>
            </div>
          </UiCard>
        </li>
      </ol>
    </div>
  </AdminShell>
</template>
