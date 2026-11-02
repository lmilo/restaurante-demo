<script setup lang="ts">
/**
 * Ventas por hora: columnas de hoy (talavera) junto al promedio de los N días anteriores (piedra).
 * Columnas finas con extremo superior redondeado, rejilla de 1 px, valor solo en la hora pico y el
 * resto en tooltip (hover o foco) y en la tabla alternativa de la tarjeta.
 */
import { columnPath, niceMax, ticks } from '~/composables/dashboard/chart'
import { useElementWidth } from '~/composables/dashboard/useElementWidth'

const props = defineProps<{
  today: Array<{ hour: number; sales: number }>
  average: Array<{ hour: number; sales: number }>
  days: string
  nowHour?: number
}>()

const { money, compact } = useMoney()
const box = ref<HTMLElement | null>(null)
const width = useElementWidth(box)
const H = 300
const M = { l: 64, r: 8, t: 16, b: 30 }

const range = computed(() => {
  const active = (h: number) => (props.today[h]?.sales ?? 0) > 0 || (props.average[h]?.sales ?? 0) > 0
  const hours = Array.from({ length: 24 }, (_, h) => h).filter(active)
  const from = Math.min(10, hours[0] ?? 10)
  const to = Math.max(22, hours[hours.length - 1] ?? 22)
  return Array.from({ length: to - from + 1 }, (_, i) => from + i)
})

const plotW = computed(() => Math.max(240, width.value) - M.l - M.r)
const plotH = H - M.t - M.b
const baseY = M.t + plotH
const top = computed(() => niceMax(Math.max(...range.value.map((h) => Math.max(props.today[h]?.sales ?? 0, props.average[h]?.sales ?? 0)), 1)))
const y = (v: number) => (v / top.value) * plotH
const band = computed(() => plotW.value / range.value.length)
// Con bandas angostas (celular) las horas se pisan: etiqueta cada 2 o 3 h, siempre la hora actual
const labelEvery = computed(() => (band.value >= 24 ? 1 : band.value >= 14 ? 2 : 3))
const barW = computed(() => Math.max(4, Math.min(14, (band.value - 8) / 2)))
const yTicks = computed(() => ticks(top.value, 4))
const peak = computed(() => {
  let best = -1
  let hour = -1
  for (const h of range.value) if ((props.today[h]?.sales ?? 0) > best) { best = props.today[h]!.sales; hour = h }
  return best > 0 ? hour : -1
})

const active = ref<number | null>(null)
const tipLeft = computed(() => {
  if (active.value == null) return 0
  const i = range.value.indexOf(active.value)
  return M.l + band.value * i + band.value / 2
})
const flip = computed(() => tipLeft.value > width.value * 0.62)
const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`
</script>

<template>
  <div>
    <ul class="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted" aria-label="Leyenda">
      <li class="flex items-center gap-2"><span class="size-3 rounded-xs" style="background: var(--brand-2)" aria-hidden="true" />Hoy</li>
      <li class="flex items-center gap-2"><span class="size-3 rounded-xs" style="background: var(--line-strong)" aria-hidden="true" />Promedio de {{ days }} días</li>
    </ul>
    <div ref="box" class="relative" @pointerleave="active = null">
      <svg :width="Math.max(240, width)" :height="H" role="img" :aria-label="`Ventas por hora de hoy contra el promedio de ${days} días. Usa la tabla para ver cada valor.`" class="block overflow-visible">
        <g>
          <template v-for="t in yTicks" :key="t">
            <line :x1="M.l" :x2="M.l + plotW" :y1="baseY - y(t)" :y2="baseY - y(t)" stroke="var(--line)" stroke-width="1" />
            <text :x="M.l - 10" :y="baseY - y(t)" text-anchor="end" dominant-baseline="middle" class="tabular fill-ink-muted text-[13px]">{{ t === 0 ? '$ 0' : compact(t) }}</text>
          </template>
        </g>
        <g v-for="(h, i) in range" :key="h">
          <text v-if="h % labelEvery === 0 || h === nowHour" :x="M.l + band * i + band / 2" :y="baseY + 20" text-anchor="middle" :class="['tabular text-[13px]', h === nowHour ? 'fill-ink font-bold' : 'fill-ink-muted']">{{ h }}</text>
          <rect v-if="active === h" :x="M.l + band * i" :y="M.t" :width="band" :height="plotH" fill="var(--surface-2)" opacity="0.8" />
          <path :d="columnPath(M.l + band * i + band / 2 - barW - 1, baseY, barW, y(average[h]?.sales ?? 0))" fill="var(--line-strong)" />
          <path :d="columnPath(M.l + band * i + band / 2 + 1, baseY, barW, y(today[h]?.sales ?? 0))" fill="var(--brand-2)" />
          <text v-if="h === peak" :x="M.l + band * i + band / 2 + 1 + barW / 2" :y="baseY - y(today[h]!.sales) - 6" text-anchor="middle" class="tabular fill-ink text-[13px] font-bold">{{ compact(today[h]!.sales) }}</text>
          <rect
            :x="M.l + band * i" :y="M.t" :width="band" :height="plotH + 24" fill="transparent" tabindex="0"
            :aria-label="`${hourLabel(h)}: hoy ${money(today[h]?.sales ?? 0)}, promedio ${money(average[h]?.sales ?? 0)}`"
            class="outline-none focus-visible:stroke-[var(--focus)] focus-visible:stroke-2"
            @pointerenter="active = h" @focus="active = h" @blur="active = null"
          />
        </g>
        <line :x1="M.l" :x2="M.l + plotW" :y1="baseY" :y2="baseY" stroke="var(--line-strong)" stroke-width="1" />
      </svg>
      <div
        v-if="active != null" role="status"
        class="pointer-events-none absolute top-2 z-10 min-w-44 rounded-control border border-line bg-surface-raised p-3 text-sm shadow-md"
        :style="flip ? { left: `${tipLeft - 8}px`, transform: 'translateX(-100%)' } : { left: `${tipLeft + 8}px` }"
      >
        <p class="mb-1.5 font-bold text-ink-muted">{{ hourLabel(active) }} a {{ String(active).padStart(2, '0') }}:59</p>
        <p class="flex items-center justify-between gap-4">
          <span class="flex items-center gap-2 text-ink-muted"><span class="h-0.5 w-3" style="background: var(--brand-2)" aria-hidden="true" />Hoy</span>
          <strong class="tabular text-base">{{ money(today[active]?.sales ?? 0) }}</strong>
        </p>
        <p class="flex items-center justify-between gap-4">
          <span class="flex items-center gap-2 text-ink-muted"><span class="h-0.5 w-3" style="background: var(--line-strong)" aria-hidden="true" />Promedio</span>
          <strong class="tabular text-base">{{ money(average[active]?.sales ?? 0) }}</strong>
        </p>
      </div>
    </div>
  </div>
</template>
