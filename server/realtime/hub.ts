import type { DomainEvent } from '../../shared/types'
import { matchesChannels } from '../domain/channels'

/**
 * Reparto en memoria de eventos a los suscriptores SSE de esta instancia.
 * La fuente es Postgres (order_events + NOTIFY); con varias instancias cada una
 * escucha NOTIFY y reparte a sus propios clientes.
 */
export interface Subscriber {
  tenantId: string
  channels: string[]
  send: (event: DomainEvent) => void
}

const g = globalThis as unknown as { __rdHub?: Set<Subscriber> }
const subscribers = (g.__rdHub ??= new Set<Subscriber>())

export function subscribe(sub: Subscriber) {
  subscribers.add(sub)
  return () => subscribers.delete(sub)
}

export function publish(tenantId: string, event: DomainEvent) {
  for (const s of subscribers) {
    if (s.tenantId === tenantId && matchesChannels(event.channels, s.channels)) {
      try {
        s.send(event)
      } catch {
        // Conexión SSE ya cerrada: se da de baja; el cliente reconecta y retoma con `after`
        subscribers.delete(s)
      }
    }
  }
}

export function subscriberCount() {
  return subscribers.size
}
