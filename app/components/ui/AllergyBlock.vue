<script setup lang="ts">
/**
 * Alergia: siempre la palabra ALERGIA + escudo, nunca solo el icono ni solo el color.
 * - `variant="kds"`: bloque rojo sólido de la TV (30/800, filete izquierdo de 8 px, sin trama).
 * - `variant="staff"`: bloque en rojo suave para el detalle y la confirmación de la mesera y caja.
 *
 *   <UiAllergyBlock :note="item.allergy?.note" :seat="item.seat" variant="kds" />
 *   // → ALERGIA · Maní · puesto 2   (note null = "se marcó alergia sin detalle")
 */
const props = withDefaults(defineProps<{ note?: string | null; seat?: number | null; item?: string; variant?: 'staff' | 'kds' }>(), {
  variant: 'staff'
})

const detail = computed(() => {
  const parts = [props.note?.trim() || 'Preguntar a la mesera']
  if (props.item) parts.unshift(props.item)
  if (props.seat) parts.push(`puesto ${props.seat}`)
  return parts.join(' · ')
})
</script>

<template>
  <div
    v-if="variant === 'kds'"
    role="note"
    class="flex items-start gap-3 rounded-xs border-l-8 border-[var(--kds-allergy-edge)] bg-[var(--kds-allergy-bg)] px-3.5 py-2.5 text-[var(--kds-allergy-on)]"
  >
    <Icon name="lucide:shield-alert" class="mt-0.5 size-8 shrink-0 [&_*]:stroke-[2.5]" aria-hidden="true" />
    <div class="min-w-0 leading-[1.15]">
      <p class="text-[17px] font-black tracking-[0.14em]">ALERGIA</p>
      <p class="text-kds-allergy font-black">{{ detail }}</p>
    </div>
  </div>
  <div v-else role="note" class="flex items-start gap-2.5 rounded-control border-2 border-danger bg-danger-bg px-3 py-2.5 text-danger-fg">
    <Icon name="lucide:shield-alert" class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
    <p class="text-[15px] leading-snug">
      <span class="font-black tracking-[0.08em]">ALERGIA</span>
      <span class="font-bold"> · {{ detail }}</span>
    </p>
  </div>
</template>
