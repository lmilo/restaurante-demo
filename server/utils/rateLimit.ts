/**
 * Límite de ventana deslizante en memoria (por instancia, se pierde al reiniciar). Sirve de freno
 * barato para rutas públicas que no tienen usuario; no sustituye al límite del proxy.
 */
export interface RateLimiter {
  /** Registra un intento. `false` = excedió el límite y no se registra (retryAfterMs dice cuándo). */
  hit: (key: string, now?: number) => { ok: true } | { ok: false; retryAfterMs: number }
  reset: () => void
}

export function createRateLimiter(max: number, windowMs: number): RateLimiter {
  const hits = new Map<string, number[]>()
  return {
    hit(key, now = Date.now()) {
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
      if (recent.length >= max) {
        hits.set(key, recent)
        return { ok: false, retryAfterMs: windowMs - (now - recent[0]!) }
      }
      recent.push(now)
      hits.set(key, recent)
      // Poda ocasional: las llaves vencidas no se acumulan
      if (hits.size > 5000) for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k)
      return { ok: true }
    },
    reset: () => hits.clear()
  }
}
