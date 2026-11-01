/**
 * Clave de idempotencia (UUIDv7) para un comando que no debe repetirse: enviar a cocina, cobrar.
 *
 *   const idem = useIdempotencyKey()
 *   await idem.run((key) => api(`/api/orders/${id}/send`, { method: 'POST', body, idempotencyKey: key }))
 *
 * - Si el comando falla, la clave se conserva: reintentar con el MISMO cuerpo es seguro.
 * - Si cambias el cuerpo (otro plato, otro monto), llama `renew()` antes: la misma clave con otro
 *   cuerpo responde 422 idempotency_key_reused.
 * - Tras un éxito, `run` renueva sola la clave para el siguiente comando.
 */
export function useIdempotencyKey() {
  const key = ref(uuidv7())

  function renew() {
    key.value = uuidv7()
  }

  async function run<T>(fn: (key: string) => Promise<T>): Promise<T> {
    const result = await fn(key.value)
    renew()
    return result
  }

  return { key: readonly(key), renew, run }
}
