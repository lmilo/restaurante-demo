<script setup lang="ts">
/**
 * Diálogo propio del panel (nunca window.confirm/alert/prompt). Usa <dialog> nativo con showModal():
 * trae el foco atrapado, Esc para cerrar y rol de diálogo. El contenido solo existe mientras está abierto,
 * así los campos de adentro arrancan vacíos cada vez.
 *
 *   <PlataformaDialog v-model:open="ask" title="¿Pausar el bar?">
 *     …campos…
 *     <template #footer="{ close }"><button class="pf-btn pf-btn--secondary" @click="close">Cancelar</button>…</template>
 *   </PlataformaDialog>
 */
defineProps<{ title: string; description?: string }>()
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
</script>

<template>
  <dialog ref="el" class="pf-dialog" :aria-labelledby="`${uid}-t`" :aria-describedby="description ? `${uid}-d` : undefined" @close="open = false" @cancel="open = false">
    <template v-if="open">
      <h2 :id="`${uid}-t`" class="or-display">{{ title }}</h2>
      <p v-if="description" :id="`${uid}-d`" class="pf-hint">{{ description }}</p>
      <div class="pf-stack" style="margin-top: 1rem"><slot :close="close" /></div>
      <div v-if="$slots.footer" class="pf-dialog__foot"><slot name="footer" :close="close" /></div>
    </template>
  </dialog>
</template>
