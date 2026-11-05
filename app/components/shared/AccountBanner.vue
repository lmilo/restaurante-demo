<script setup lang="ts">
/**
 * Aviso de la cuenta con Otra Ronda. Pausada: todos los roles (solo se puede cobrar y cerrar lo abierto).
 * Con pago pendiente: solo el admin. El estado llega en `me.account` y se refresca con `settings.updated`.
 */
const session = useSession()
onMounted(() => { if (session.loggedIn.value && !session.me.value) void session.loadMe().catch(() => {}) })
const status = computed(() => session.me.value?.account?.status ?? 'active')
const show = computed(() => status.value === 'suspended' || (status.value === 'past_due' && session.role.value === 'admin'))
</script>

<template>
  <UiBanner
    v-if="show && status === 'suspended'"
    tone="danger"
    icon="pause"
    title="Cuenta pausada: solo puedes cobrar y cerrar lo que ya estaba abierto. Escríbele a Otra Ronda para reactivarla."
  />
  <UiBanner
    v-else-if="show"
    tone="warning"
    icon="circle-alert"
    title="Tienes un pago pendiente con Otra Ronda. Si ya pagaste, avísanos para ponerte al día."
  />
</template>
