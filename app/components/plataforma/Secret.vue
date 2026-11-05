<script setup lang="ts">
/**
 * Valor que se muestra UNA vez (enlace de activación, PIN temporal, códigos de recuperación):
 * con «Copiar», aviso accesible y, si se pasa `whatsapp`, «Enviar por WhatsApp».
 */
const props = defineProps<{ label: string; value: string; whatsapp?: string; copyLabel?: string }>()
const copied = ref(false)
const failed = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

async function copy() {
  failed.value = false
  try {
    await navigator.clipboard.writeText(props.value)
    copied.value = true
  } catch {
    // Sin permiso de portapapeles (http fuera de localhost): se selecciona el texto para Ctrl+C
    failed.value = true
    const node = document.getElementById(`${id}-v`)
    if (node) {
      const range = document.createRange()
      range.selectNodeContents(node)
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
    }
  }
  clearTimeout(timer)
  timer = setTimeout(() => (copied.value = false), 3000)
}
onBeforeUnmount(() => clearTimeout(timer))
const id = useId()
</script>

<template>
  <div class="pf-secret">
    <span class="or-label" style="color: var(--or-fg-muted)">{{ label }}</span>
    <div :id="`${id}-v`" class="pf-secret__value"><slot>{{ value }}</slot></div>
    <div class="pf-actions">
      <button type="button" class="pf-btn pf-btn--secondary pf-btn--sm" @click="copy">
        <Icon :name="copied ? 'lucide:check' : 'lucide:copy'" aria-hidden="true" />
        {{ copyLabel ?? 'Copiar' }}
      </button>
      <a v-if="whatsapp" class="pf-btn pf-btn--secondary pf-btn--sm" :href="whatsapp" target="_blank" rel="noopener">
        <Icon name="lucide:message-circle" aria-hidden="true" />
        Enviar por WhatsApp
      </a>
      <span class="pf-ok" role="status" aria-live="polite">{{ copied ? 'Copiado' : '' }}</span>
      <span v-if="failed" class="pf-err" role="alert">No se pudo copiar. Selecciónalo y usa Ctrl+C.</span>
    </div>
  </div>
</template>
