<script setup lang="ts">
/**
 * Diálogo propio del panel (nunca window.confirm/alert/prompt). Usa <dialog> nativo con showModal():
 * trae el foco atrapado, Esc y clic fuera para cerrar (salvo con `busy`) y rol de diálogo. El contenido solo existe mientras está abierto,
 * así los campos de adentro arrancan vacíos cada vez.
 *
 *   <PlataformaDialog v-model:open="ask" title="¿Pausar el bar?">
 *     …campos…
 *     <template #footer="{ close }"><button class="pf-btn pf-btn--secondary" @click="close">Cancelar</button>…</template>
 *   </PlataformaDialog>
 */
const props = defineProps<{ title: string; description?: string; busy?: boolean }>()
const open = defineModel<boolean>('open', { default: false })
const el = ref<HTMLDialogElement | null>(null)
const uid = useId()

watch(
  open,
  (v) => {
    const d = el.value
    if (!d) return
    if (v && !d.open) d.showModal()
    if (!v && d.open) d.close()
  },
  { flush: 'post' }
)
const close = () => {
  open.value = false
}
// Con una petición en vuelo, Esc y el clic en el fondo no cierran: el usuario perdería el resultado de lo que ya salió
function onCancel(e: Event) {
  if (props.busy) return e.preventDefault()
  open.value = false
}
function onBackdrop(e: MouseEvent) {
  if (e.target === el.value && !props.busy) open.value = false
}
</script>

<template>
  <dialog ref="el" class="pf-dialog" :aria-labelledby="`${uid}-t`" :aria-describedby="description ? `${uid}-d` : undefined" @close="open = false" @cancel="onCancel" @click="onBackdrop">
    <template v-if="open">
      <h2 :id="`${uid}-t`" class="or-display">{{ title }}</h2>
      <p v-if="description" :id="`${uid}-d`" class="pf-hint">{{ description }}</p>
      <div class="pf-stack" style="margin-top: 1rem"><slot :close="close" /></div>
      <div v-if="$slots.footer" class="pf-dialog__foot"><slot name="footer" :close="close" /></div>
    </template>
  </dialog>
</template>
