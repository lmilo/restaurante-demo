/**
 * Cuenta pausada por Otra Ronda: el servidor responde 423 a todo lo que vende (mesas nuevas, pedidos).
 * Las pantallas del equipo deshabilitan esas acciones y muestran el motivo en vez de dejar llegar al rechazo.
 * El estado viaja en `me.account` y se refresca con `settings.updated`.
 */
export function useAccountPaused() {
  const session = useSession()
  const paused = computed(() => session.me.value?.account?.status === 'suspended')
  return {
    paused,
    reason: 'Cuenta pausada: por ahora no puedes abrir mesas ni enviar pedidos nuevos. Escríbele a Otra Ronda para reactivarla.'
  }
}
